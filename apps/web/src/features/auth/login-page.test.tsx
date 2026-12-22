import {
  DEFAULT_USER_SETTINGS,
  type Me,
  type Notification,
  OIDC_ERROR_CODES,
  type Vehicle,
} from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notificationIntId } from '@/features/notifications/device-notifications';
import { notificationsQuery } from '@/features/notifications/queries';
import { PENDING_KEY } from '@/features/oidc/pending';
import { challengeOf } from '@/features/oidc/pkce';
import { vehiclesQuery } from '@/features/vehicles/queries';
import i18n from '@/i18n';
import {
  createTestQueryClient,
  type MockResponse,
  mockApi,
  mockMediaQuery,
  setServerMode,
} from '@/test/render';
import { renderApp } from '@/test/render-app';
import { meQuery } from './queries';

/** The native side of the phone notifications: only `DeviceNotificationsSync` and `NotificationTapHandler` load it. */
const native = vi.hoisted(() => ({
  getNotificationPermission: vi.fn(),
  requestNotificationPermission: vi.fn(),
  showNotifications: vi.fn(),
  onNotificationTap: vi.fn(async () => async () => {}),
}));
vi.mock('@/lib/native-notifications', () => native);

/** Leaving the SPA (`location.assign`, which jsdom cannot spy on) and the system browser of the app. */
const navigation = vi.hoisted(() => ({ goTo: vi.fn(), openInBrowser: vi.fn(async () => {}) }));
vi.mock('@/lib/external-navigation', () => ({ goTo: navigation.goTo }));
vi.mock('@/lib/native-browser', () => ({ openInBrowser: navigation.openInBrowser }));
/** The links that open the app: none arrives in these tests. */
vi.mock('@/lib/native-app-url', () => ({ onAppUrl: vi.fn(async () => async () => {}) }));

const noOidc: MockResponse = { body: { oidc: null } };
const withOidc: MockResponse = { body: { oidc: { name: 'Authentik' } } };

/**
 * The whole app on `path` (`/login` by default) with no session; `signIn` answers the sign-in request and
 * `authConfig` the OIDC configuration of the server (none by default).
 */
function renderLogin(signIn: MockResponse, { authConfig = noOidc, path = '/login' } = {}) {
  const fetchMock = mockApi({
    'GET /me': { status: 401, body: { type: 'about:blank', title: 'Unauthorized', status: 401 } },
    'POST /auth/sign-in/email': signIn,
    'GET /public/auth-config': authConfig,
  });
  return renderApp(path).then((rendered) => ({ ...rendered, fetchMock }));
}

async function submitLogin(user: Awaited<ReturnType<typeof renderLogin>>['user']) {
  await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
  await user.type(screen.getByLabelText('Contraseña'), 'secret-password');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('login page', () => {
  it('shows a disabled account message when sign-in returns 403', async () => {
    const { user } = await renderLogin({ status: 403, body: { message: 'This account is disabled' } });

    await submitLogin(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta cuenta está desactivada. Contacta con el administrador de la instancia.',
    );
    expect(screen.queryByText('Email o contraseña incorrectos')).not.toBeInTheDocument();
  });

  it('shows invalid credentials when sign-in returns 401', async () => {
    const { user } = await renderLogin({
      status: 401,
      body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' },
    });

    await submitLogin(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos');
  });

  describe('OIDC', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      navigation.goTo.mockReset();
      navigation.openInBrowser.mockReset();
    });

    it('shows the OIDC button with the provider name', async () => {
      await renderLogin({ status: 200, body: {} }, { authConfig: withOidc });

      expect(await screen.findByRole('button', { name: 'Entrar con Authentik' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
    });

    it.each([
      ['no OIDC', noOidc],
      [
        'an older server (404)',
        { status: 404, body: { type: 'about:blank', title: 'Not Found', status: 404 } },
      ],
      ['a failing server (500)', { status: 500, body: { type: 'about:blank', title: 'Error', status: 500 } }],
    ])('hides the OIDC button without OIDC: %s', async (_case, authConfig) => {
      const { user, fetchMock } = await renderLogin(
        { status: 401, body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' } },
        { authConfig },
      );
      await waitFor(() =>
        expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/public/auth-config'))).toBe(
          true,
        ),
      );

      expect(screen.queryByRole('button', { name: /Entrar con/ })).not.toBeInTheDocument();
      // The password login still works.
      await submitLogin(user);
      expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos');
    });

    it('starts the web OIDC login', async () => {
      const { user, fetchMock } = await renderLogin({ status: 200, body: {} }, { authConfig: withOidc });
      const button = await screen.findByRole('button', { name: 'Entrar con Authentik' });
      const requests = fetchMock.mock.calls.length;

      await user.click(button);

      expect(navigation.goTo).toHaveBeenCalledExactlyOnceWith('/api/auth/oidc/login');
      expect(fetchMock).toHaveBeenCalledTimes(requests);
      expect(navigation.openInBrowser).not.toHaveBeenCalled();
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it('starts the app OIDC login in the system browser', async () => {
      vi.stubEnv('MODE', 'native');
      setServerMode('https://ikrive.example.com');
      const { user } = await renderLogin({ status: 200, body: {} }, { authConfig: withOidc });

      await user.click(await screen.findByRole('button', { name: 'Entrar con Authentik' }));

      await waitFor(() => expect(navigation.openInBrowser).toHaveBeenCalledTimes(1));
      const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as {
        verifier: string;
        serverUrl: string;
        createdAt: number;
      };
      expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(pending.serverUrl).toBe('https://ikrive.example.com');
      expect(navigation.openInBrowser).toHaveBeenCalledWith(
        `https://ikrive.example.com/api/auth/oidc/login?client=app&code_challenge=${await challengeOf(pending.verifier)}`,
      );
      expect(navigation.goTo).not.toHaveBeenCalled();
    });

    it.each([
      ...OIDC_ERROR_CODES.map((code) => [code, code] as const),
      ['an unknown value', '<b>ataque</b>'] as const,
    ])('shows the message of an OIDC error: %s', async (_case, value) => {
      const code = (OIDC_ERROR_CODES as readonly string[]).includes(value) ? value : 'provider_error';
      const message = i18n.t(`auth.oidcErrors.${code}`);
      const { router } = await renderLogin(
        { status: 200, body: {} },
        { path: `/login?oidc_error=${encodeURIComponent(value)}` },
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      // Never the received value itself.
      expect(screen.getByRole('alert').textContent).not.toContain(value);
      // The parameter goes away without a new history entry, and the message stays.
      await waitFor(() => expect(router.state.location.search).toEqual({}));
      expect(router.history.length).toBe(1);
      expect(screen.getByRole('alert')).toHaveTextContent(message);
    });
  });

  describe('forgotten password', () => {
    const withReset: MockResponse = { body: { oidc: null, passwordReset: true } };
    const LINK = { name: 'He olvidado mi contraseña' };

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      ['in the web', () => {}],
      [
        'in the app with a server',
        () => {
          vi.stubEnv('MODE', 'native');
          setServerMode('https://ikrive.example.com');
        },
      ],
    ])('links to the reset when the server offers it: %s', async (_case, prepare) => {
      prepare();
      const { user, router } = await renderLogin({ status: 200, body: {} }, { authConfig: withReset });

      await user.click(await screen.findByRole('link', LINK));

      expect(await screen.findByRole('heading', { name: 'Restablecer contraseña' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/forgot-password');
    });

    it.each<[string, MockResponse, string]>([
      ['no SMTP', { body: { oidc: null, passwordReset: false } }, 'success'],
      ['an older server', noOidc, 'success'],
      [
        'a failing server',
        { status: 500, body: { type: 'about:blank', title: 'Error', status: 500 } },
        'error',
      ],
    ])('hides the link: %s', async (_case, authConfig, status) => {
      const { queryClient } = await renderLogin({ status: 200, body: {} }, { authConfig });

      await waitFor(() => expect(queryClient.getQueryState(['auth-config'])?.status).toBe(status));
      expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
      expect(screen.queryByRole('link', LINK)).not.toBeInTheDocument();
    });

    it('hides the link while the configuration loads', async () => {
      let respond = (_response: MockResponse) => {};
      mockApi({
        'GET /me': { status: 401, body: { type: 'about:blank', title: 'Unauthorized', status: 401 } },
        'GET /public/auth-config': () =>
          new Promise<MockResponse>((resolve) => {
            respond = resolve;
          }),
      });
      await renderApp('/login');

      expect(await screen.findByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
      expect(screen.queryByRole('link', LINK)).not.toBeInTheDocument();
      respond(withReset);

      expect(await screen.findByRole('link', LINK)).toBeInTheDocument();
    });
  });

  describe('server link', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('native app: shows the saved server and a link to change it', async () => {
      vi.stubEnv('MODE', 'native');
      setServerMode('https://ikrive.example.com');
      const { user, router } = await renderLogin({ status: 200, body: {} });

      expect(await screen.findByText('Servidor: ikrive.example.com')).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'Cambiar servidor' }));

      expect(await screen.findByLabelText('Dirección del servidor')).toHaveValue(
        'https://ikrive.example.com',
      );
      expect(router.state.location.pathname).toBe('/server');
    });

    it('web: shows no server link', async () => {
      await renderLogin({ status: 200, body: {} });

      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
      expect(screen.queryByText(/Servidor:/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Cambiar servidor' })).not.toBeInTheDocument();
    });
  });
});

describe('switching accounts without logging out', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    native.getNotificationPermission.mockReset();
    native.showNotifications.mockReset();
  });

  const unauthorized: MockResponse = {
    status: 401,
    body: { type: 'about:blank', title: 'Unauthorized', status: 401 },
  };
  const berta: Me = { id: 'u2', name: 'Berta', email: 'berta@example.com', role: 'user' };
  const notification = (id: string, createdAt: string): Notification => ({
    id,
    type: 'schedule_overdue',
    title: `Aviso ${id}`,
    body: null,
    link: null,
    readAt: null,
    createdAt,
  });
  const anaNotification = notification('ana-n1', '2026-11-10T09:00:00.000Z');
  const bertaNotification = notification('berta-n1', '2026-11-10T08:00:00.000Z');
  const anaVehicle: Vehicle = {
    id: 'ana-v1',
    name: 'Coche de Ana',
    make: 'Toyota',
    model: 'Corolla',
    version: null,
    year: 2021,
    plate: '4821 LKP',
    vin: null,
    type: 'car',
    fuelType: 'hybrid',
    purchaseDate: null,
    purchasePrice: null,
    purchaseOdometer: null,
    notes: null,
    soldAt: null,
    archivedAt: null,
    status: 'active',
    photoUrl: null,
    odometer: { value: 50_040, date: '2026-11-01' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('native app: signing in as another account never uses the cache of the previous one', async () => {
    vi.stubEnv('MODE', 'native');
    mockMediaQuery(true);
    setServerMode('https://ikrive.example.com');
    native.getNotificationPermission.mockResolvedValue('granted');
    native.showNotifications.mockResolvedValue(undefined);
    localStorage.setItem('ikrive.notificationPermissionAsked', '2026-11-01T08:00:00.000Z');
    // Berta already used this device: anything newer than her cut-off becomes a phone notification.
    localStorage.setItem(
      'ikrive.deviceNotifications.u2',
      JSON.stringify({ since: '2026-11-09T08:00:00.000Z', seen: [] }),
    );
    // Ana's session expired without useLogout: her data is still cached within its gcTime.
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(meQuery.queryKey, null);
    queryClient.setQueryData(notificationsQuery.queryKey, {
      items: [anaNotification],
      total: 1,
      unreadCount: 1,
    });
    queryClient.setQueryData(vehiclesQuery('active').queryKey, [anaVehicle]);
    let signedIn = false;
    mockApi({
      'GET /me': () => (signedIn ? { body: berta } : unauthorized),
      'POST /auth/sign-in/email': () => {
        signedIn = true;
        return { body: {} };
      },
      'GET /settings': { body: DEFAULT_USER_SETTINGS },
      'GET /notifications': { body: { items: [bertaNotification], total: 1, unreadCount: 1 } },
      'GET /vehicles': { body: [] },
      'GET /public/auth-config': noOidc,
    });
    const { user } = await renderApp('/login', { queryClient });

    await user.type(await screen.findByLabelText('Email'), berta.email);
    await user.type(screen.getByLabelText('Contraseña'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { name: 'Hola, Berta' })).toBeInTheDocument();
    expect(screen.queryByText('Coche de Ana')).not.toBeInTheDocument();
    await waitFor(() => expect(native.showNotifications).toHaveBeenCalled());
    expect(native.showNotifications).toHaveBeenCalledTimes(1);
    expect(native.showNotifications).toHaveBeenCalledWith([
      {
        id: notificationIntId(bertaNotification.id),
        title: 'Aviso berta-n1',
        body: '',
        extra: { userId: berta.id, notificationId: bertaNotification.id, link: bertaNotification.link },
      },
    ]);
    // Berta's cut-off is her own page, not Ana's.
    expect(JSON.parse(localStorage.getItem('ikrive.deviceNotifications.u2') ?? 'null')).toEqual({
      since: bertaNotification.createdAt,
      seen: [bertaNotification.id],
    });
  });
});
