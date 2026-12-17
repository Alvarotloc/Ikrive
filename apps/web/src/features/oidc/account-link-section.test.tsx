import { DEFAULT_USER_SETTINGS, type Me } from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type MockResponse, mockApi, mockMediaQuery, setServerMode } from '@/test/render';
import { renderApp } from '@/test/render-app';

const navigation = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('@/lib/external-navigation', () => ({ goTo: navigation.goTo }));

/** The native side of the app (notifications and links): no tap nor link arrives in these tests. */
vi.mock('@/lib/native-notifications', () => ({
  getNotificationPermission: vi.fn(async () => 'denied'),
  requestNotificationPermission: vi.fn(async () => 'denied'),
  showNotifications: vi.fn(async () => {}),
  onNotificationTap: vi.fn(async () => async () => {}),
}));
vi.mock('@/lib/native-app-url', () => ({ onAppUrl: vi.fn(async () => async () => {}) }));

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
const withOidc: MockResponse = { body: { oidc: { name: 'Authentik' } } };
const noOidc: MockResponse = { body: { oidc: null } };
const credential = { id: 'a1', providerId: 'credential', accountId: 'u1', userId: 'u1' };
const oidcAccount = { id: 'a2', providerId: 'oidc', accountId: 'sub-1', userId: 'u1' };
const LINK_URL = 'https://auth.example.com/application/o/authorize/?client_id=ikrive&state=s';

/** The whole app on `path` (`/settings` by default), with a signed-in user. */
async function renderSettings({
  authConfig = withOidc,
  accounts = [credential] as object[],
  link = { body: { url: LINK_URL } } as MockResponse,
  path = '/settings',
} = {}) {
  mockMediaQuery(true);
  const fetchMock = mockApi({
    'GET /me': { body: me },
    'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
    'GET /notification-channels': { body: [] },
    'GET /settings/calendar-feed': { body: { enabled: false, createdAt: null } },
    'GET /me/api-tokens': { body: [] },
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /public/auth-config': authConfig,
    'GET /auth/list-accounts': { body: accounts },
    'POST /auth/oidc/link': link,
  });
  const rendered = await renderApp(path);
  const requests = (path: string) =>
    fetchMock.mock.calls.filter(([input]) => new URL(String(input), location.origin).pathname === path);
  return { ...rendered, fetchMock, requests };
}

describe('AccountLinkSection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    navigation.goTo.mockReset();
    toast.dismiss();
  });

  it.each([
    ['Vinculada', [credential, oidcAccount], 'Volver a vincular'],
    ['Sin vincular', [credential], 'Vincular con Authentik'],
  ])('shows the linked status: %s', async (status, accounts, button) => {
    await renderSettings({ accounts });

    expect(await screen.findByText('Inicio de sesión con Authentik')).toBeInTheDocument();
    expect(await screen.findByText(status)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeEnabled();
    expect(screen.getByText(/tiene que ser el de esta cuenta y estar verificado/)).toBeInTheDocument();
  });

  it('hides the section without OIDC', async () => {
    const { requests } = await renderSettings({ authConfig: noOidc });

    await waitFor(() => expect(requests('/api/public/auth-config')).toHaveLength(1));
    expect(await screen.findByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(screen.queryByText(/Inicio de sesión con/)).not.toBeInTheDocument();
    // The one of the password card: this one asks for nothing.
    await waitFor(() => expect(requests('/api/auth/list-accounts')).toHaveLength(1));
  });

  it('hides the section in the app', async () => {
    vi.stubEnv('MODE', 'native');
    setServerMode('https://ikrive.example.com', 'tok');
    const { requests } = await renderSettings();

    expect(await screen.findByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(screen.queryByText(/Inicio de sesión con/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vincular/ })).not.toBeInTheDocument();
    // The one of the password card: this one asks for nothing.
    await waitFor(() => expect(requests('/api/auth/list-accounts')).toHaveLength(1));
  });

  it.each([
    ['not linked', [credential], 'Vincular con Authentik'],
    ['already linked', [credential, oidcAccount], 'Volver a vincular'],
  ])('starts the link: %s', async (_case, accounts, button) => {
    const { user, requests } = await renderSettings({ accounts });

    await user.click(await screen.findByRole('button', { name: button }));

    await waitFor(() => expect(navigation.goTo).toHaveBeenCalledExactlyOnceWith(LINK_URL));
    const [[, init]] = requests('/api/auth/oidc/link') as [[unknown, RequestInit | undefined]];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).has('content-type')).toBe(false);
  });

  it.each([
    [
      '503',
      { status: 503, body: { code: 'PROVIDER_UNAVAILABLE', message: 'Provider unavailable' } },
      'El proveedor de inicio de sesión no está disponible ahora mismo. Inténtalo más tarde.',
    ],
    ['500', { status: 500, body: { message: 'boom' } }, 'Algo ha ido mal'],
  ])('shows why the link could not start: %s', async (_case, link, message) => {
    const { user } = await renderSettings({ link });

    await user.click(await screen.findByRole('button', { name: 'Vincular con Authentik' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(navigation.goTo).not.toHaveBeenCalled();
  });

  it('confirms a linked account', async () => {
    const { router, requests } = await renderSettings({
      accounts: [credential, oidcAccount],
      path: '/settings?oidc=linked',
    });

    expect(
      await screen.findByText('Cuenta vinculada. Ya puedes entrar con el proveedor.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(router.state.location.pathname).toBe('/settings');
    expect(router.history.length).toBe(1);
    expect(await screen.findByText('Vinculada')).toBeInTheDocument();
    expect(requests('/api/auth/list-accounts').length).toBeGreaterThanOrEqual(1);
  });

  it.each([
    [
      'email_mismatch',
      withOidc,
      'El email de la cuenta del proveedor no coincide con el de tu cuenta de Ikrive.',
    ],
    [
      '<b>nope</b>',
      withOidc,
      'No se ha podido completar el inicio de sesión con el proveedor. Vuelve a intentarlo.',
    ],
    [
      'provider_unavailable',
      noOidc,
      'El proveedor de inicio de sesión no está disponible ahora mismo. Inténtalo más tarde.',
    ],
  ])('shows the link error: %s', async (value, authConfig, message) => {
    const { router } = await renderSettings({
      authConfig,
      path: `/settings?oidc_error=${encodeURIComponent(value)}`,
    });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(value)).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(router.history.length).toBe(1);
  });
});
