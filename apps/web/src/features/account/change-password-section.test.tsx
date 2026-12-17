import { DEFAULT_USER_SETTINGS, type Me } from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSessionToken } from '@/lib/server';
import { type MockResponse, type MockRoutes, mockApi, mockMediaQuery, setServerMode } from '@/test/render';
import { renderApp } from '@/test/render-app';

/** The native side of the app (notifications and links): no tap nor link arrives in these tests. */
vi.mock('@/lib/native-notifications', () => ({
  getNotificationPermission: vi.fn(async () => 'denied'),
  requestNotificationPermission: vi.fn(async () => 'denied'),
  showNotifications: vi.fn(async () => {}),
  onNotificationTap: vi.fn(async () => async () => {}),
}));
vi.mock('@/lib/native-app-url', () => ({ onAppUrl: vi.fn(async () => async () => {}) }));

const SERVER = 'https://ikrive.example.com';
const CURRENT = 'correct-horse-battery';
const NEW = 'new-horse-battery-staple';
const GENERIC_ERROR = 'No se ha podido cambiar la contraseña. Vuelve a intentarlo.';

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
const credential = { id: 'a1', providerId: 'credential', accountId: 'u1', userId: 'u1' };
const oidcAccount = { id: 'a2', providerId: 'oidc', accountId: 'sub-1', userId: 'u1' };
const changed: MockResponse = { body: { token: 'unsigned', user: me } };

/** The whole app on Settings; `accounts` answers the accounts of the user and `change` the change of password. */
async function renderSettings({
  accounts = { body: [credential] } as MockRoutes[string],
  change = changed as MockRoutes[string],
} = {}) {
  mockMediaQuery(true);
  const fetchMock = mockApi({
    'GET /me': { body: me },
    'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
    'GET /notification-channels': { body: [] },
    'GET /settings/calendar-feed': { body: { enabled: false, createdAt: null } },
    'GET /me/api-tokens': { body: [] },
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'PATCH /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /public/auth-config': { body: { oidc: null } },
    'GET /auth/list-accounts': accounts,
    'POST /auth/change-password': change,
  });
  const rendered = await renderApp('/settings');
  /** The requests sent to an `/api/…` path, in order. */
  const requests = (path: string) =>
    fetchMock.mock.calls
      .map(([input, init]) =>
        input instanceof Request ? input : new Request(new URL(String(input), location.origin), init),
      )
      .filter((request) => new URL(request.url).pathname === path);
  return { ...rendered, requests, changes: () => requests('/api/auth/change-password') };
}

type Rendered = Awaited<ReturnType<typeof renderSettings>>;

async function submit(
  user: Rendered['user'],
  {
    current = CURRENT,
    next = NEW,
    confirm = next,
  }: { current?: string; next?: string; confirm?: string } = {},
) {
  await user.type(await screen.findByLabelText('Contraseña actual'), current);
  await user.type(screen.getByLabelText('Contraseña nueva'), next);
  await user.type(screen.getByLabelText('Repite la contraseña nueva'), confirm);
  await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
}

const useServer = () => {
  vi.stubEnv('MODE', 'native');
  setServerMode(SERVER, 'old-token');
};

describe('ChangePasswordSection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['in the web', () => {}],
    ['in the app with a server', useServer],
  ])('shows the card to an account with a password: %s', async (_case, prepare) => {
    prepare();
    await renderSettings({ accounts: { body: [oidcAccount, credential] } });

    expect(await screen.findByRole('heading', { name: 'Contraseña' })).toBeInTheDocument();
    expect(screen.getByText(/se cierra la sesión en tus demás dispositivos/)).toBeInTheDocument();
    expect(screen.getByText(/Los tokens de API siguen funcionando/)).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toHaveAttribute('autocomplete', 'current-password');
    for (const label of ['Contraseña nueva', 'Repite la contraseña nueva']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('autocomplete', 'new-password');
      expect(screen.getByLabelText(label)).toHaveAttribute('type', 'password');
    }
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
  });

  it.each([
    ['an account that only signs in with OIDC', { body: [oidcAccount] }, 'success'],
    ['the accounts cannot be read', { status: 500, body: { message: 'boom' } }, 'error'],
  ])('hides the card: %s', async (_case, accounts, status) => {
    const { queryClient } = await renderSettings({ accounts });

    await waitFor(() => expect(queryClient.getQueryState(['has-password'])?.status).toBe(status));
    expect(screen.getByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Contraseña' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument();
  });

  it('hides the card until it knows whether the account has a password', async () => {
    let respond = (_response: MockResponse) => {};
    const { requests } = await renderSettings({
      accounts: () =>
        new Promise<MockResponse>((resolve) => {
          respond = resolve;
        }),
    });

    expect(await screen.findByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    await waitFor(() => expect(requests('/api/auth/list-accounts')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Contraseña' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument();
    respond({ body: [credential] });

    expect(await screen.findByRole('heading', { name: 'Contraseña' })).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toBeInTheDocument();
  });

  it('sends the change, confirms it and empties the form', async () => {
    let respond = (_response: MockResponse) => {};
    const { user, changes } = await renderSettings({
      change: () =>
        new Promise<MockResponse>((resolve) => {
          respond = resolve;
        }),
    });

    await submit(user);

    await waitFor(() => expect(changes()).toHaveLength(1));
    expect(await changes()[0]?.json()).toEqual({
      currentPassword: CURRENT,
      newPassword: NEW,
      revokeOtherSessions: true,
    });
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled();
    respond(changed);

    expect(await screen.findByText('Contraseña cambiada')).toBeInTheDocument();
    for (const label of ['Contraseña actual', 'Contraseña nueva', 'Repite la contraseña nueva']) {
      expect(screen.getByLabelText(label)).toHaveValue('');
    }
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('in the app, keeps the new token and sends it from then on', async () => {
    useServer();
    const { user, requests, changes } = await renderSettings({
      change: { ...changed, headers: { 'set-auth-token': 'new-token' } },
    });

    await submit(user);

    expect(await screen.findByText('Contraseña cambiada')).toBeInTheDocument();
    expect(changes()[0]?.url).toBe(`${SERVER}/api/auth/change-password`);
    expect(changes()[0]?.headers.get('authorization')).toBe('Bearer old-token');
    expect(getSessionToken()).toBe('new-token');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Ajustes guardados')).toBeInTheDocument();
    const saved = requests('/api/settings').find((request) => request.method === 'PATCH');
    expect(saved?.headers.get('authorization')).toBe('Bearer new-token');
  });

  it.each([
    [
      'a short new password',
      { next: 'x'.repeat(7) },
      'Contraseña nueva',
      'Debe tener al menos 8 caracteres.',
    ],
    [
      'a long new password',
      { next: 'x'.repeat(129) },
      'Contraseña nueva',
      'No puede superar los 128 caracteres.',
    ],
    [
      'a different repetition',
      { confirm: `${NEW}r` },
      'Repite la contraseña nueva',
      'Las contraseñas no coinciden.',
    ],
  ])('shows the error in its field without sending it: %s', async (_case, values, label, message) => {
    const { user, changes } = await renderSettings();

    await submit(user, values);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText(label)).toBeInvalid();
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(message);
    expect(changes()).toHaveLength(0);
  });

  it('shows a wrong current password in its field', async () => {
    const { user } = await renderSettings({
      change: { status: 400, body: { code: 'INVALID_PASSWORD', message: 'Invalid password' } },
    });

    await submit(user);

    const message = 'La contraseña actual no es correcta.';
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const field = screen.getByLabelText('Contraseña actual');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(message);
    expect(field).toHaveValue(CURRENT);
    expect(screen.queryByText('Contraseña cambiada')).not.toBeInTheDocument();
  });

  it.each([
    [
      'too many attempts',
      { status: 429, body: { message: 'Too many requests. Please try again later.' } },
      'Demasiados intentos. Espera unos segundos y vuelve a probar.',
    ],
    ['an error of the server', { status: 500, body: { message: 'Something went wrong' } }, GENERIC_ERROR],
    [
      'the network',
      () => {
        throw new TypeError('Failed to fetch');
      },
      GENERIC_ERROR,
    ],
  ])('shows a translated error: %s', async (_case, change, message) => {
    const { user } = await renderSettings({ change });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(
      screen.queryByText(/Too many requests|Something went wrong|Failed to fetch/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Contraseña cambiada')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
  });
});
