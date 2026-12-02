import { DEFAULT_USER_SETTINGS, type Me } from '@ikrive/shared';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSessionToken } from '@/lib/server';
import { type MockResponse, mockApi, mockMediaQuery, setServerMode } from '@/test/render';
import { renderApp } from '@/test/render-app';
import { PENDING_KEY, PENDING_TTL_MS, savePendingLogin } from './pending';

/** The plugin side: `onAppUrl` keeps the listener so the test can open the app with a link. */
const native = vi.hoisted(() => {
  const state: { listener: ((url: string) => void) | null } = { listener: null };
  return {
    state,
    onAppUrl: vi.fn(async (listener: (url: string) => void) => {
      state.listener = listener;
      return async () => {
        state.listener = null;
      };
    }),
  };
});
vi.mock('@/lib/native-app-url', () => ({ onAppUrl: native.onAppUrl }));

/** The phone notifications of the dashboard: nothing to show. */
vi.mock('@/lib/native-notifications', () => ({
  getNotificationPermission: vi.fn(async () => 'denied'),
  requestNotificationPermission: vi.fn(async () => 'denied'),
  showNotifications: vi.fn(async () => {}),
  onNotificationTap: vi.fn(async () => async () => {}),
}));

const SERVER = 'https://ikrive.example.com';
const VERIFIER = 'v'.repeat(43);
const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
const unauthorized: MockResponse = {
  status: 401,
  body: { type: 'about:blank', title: 'Unauthorized', status: 401 },
};

/** The app on `/login`, native with a server; `exchange` answers `POST /auth/oidc/exchange`. */
async function renderLogin(exchange: MockResponse = { status: 500, body: { message: 'unexpected' } }) {
  let signedIn = false;
  /** `ikrive.oidcPending` at the moment of each exchange request (R16: gone before any request). */
  const pendingAtExchange: (string | null)[] = [];
  const fetchMock = mockApi({
    'GET /me': () => (signedIn ? { body: me } : unauthorized),
    'GET /public/auth-config': { body: { oidc: { name: 'Authentik' } } },
    'POST /auth/oidc/exchange': () => {
      pendingAtExchange.push(localStorage.getItem(PENDING_KEY));
      if (exchange.status === undefined || exchange.status < 400) signedIn = true;
      return exchange;
    },
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
    'GET /vehicles': { body: [] },
  });
  const rendered = await renderApp('/login');
  await waitFor(() => expect(native.state.listener).not.toBeNull());
  const exchanges = () =>
    fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/auth/oidc/exchange'));
  return { ...rendered, fetchMock, exchanges, pendingAtExchange };
}

/** Opens the app with `url`, as `appUrlOpen` or the launch URL would. */
const openLink = (url: string) => act(() => native.state.listener?.(url));

describe('AppUrlHandler', () => {
  beforeEach(() => {
    vi.stubEnv('MODE', 'native');
    mockMediaQuery(true);
    setServerMode(SERVER);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    native.state.listener = null;
  });

  it('exchanges the code with the pending verifier', async () => {
    const { router, exchanges, pendingAtExchange } = await renderLogin({
      body: { user: { id: 'u1' } },
      headers: { 'set-auth-token': 'signed-token' },
    });
    savePendingLogin(VERIFIER, SERVER);

    await openLink('com.ikrive.app://oidc?code=one-time_code');

    expect(await screen.findByRole('heading', { name: 'Hola, Ana' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(exchanges()).toHaveLength(1);
    const [input, init] = exchanges()[0] ?? [];
    const request = new Request(String(input), init);
    expect(await request.json()).toEqual({ code: 'one-time_code', codeVerifier: VERIFIER });
    expect(getSessionToken()).toBe('signed-token');
    expect(pendingAtExchange).toEqual([null]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it.each([
    [
      '400 INVALID_CODE',
      { status: 400, body: { code: 'INVALID_CODE', message: 'Invalid code' } },
      'El inicio de sesión ha caducado o se ha abierto en otro navegador. Vuelve a intentarlo.',
    ],
    [
      '403 without code',
      { status: 403, body: { message: 'This account is disabled' } },
      'Esta cuenta está desactivada. Contacta con el administrador de la instancia.',
    ],
    [
      '429',
      { status: 429, body: { type: 'about:blank', title: 'Too Many Requests', status: 429 } },
      'No se ha podido completar el inicio de sesión con el proveedor. Vuelve a intentarlo.',
    ],
  ])('deletes the verifier when the exchange fails: %s', async (_case, response, message) => {
    const { router, exchanges, pendingAtExchange } = await renderLogin(response);
    savePendingLogin(VERIFIER, SERVER);

    await openLink('com.ikrive.app://oidc?code=one-time_code');

    // `/login?oidc_error=<code>`: its message, and the parameter is gone.
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(router.state.location.pathname).toBe('/login');
    expect(exchanges()).toHaveLength(1);
    expect(pendingAtExchange).toEqual([null]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    expect(getSessionToken()).toBeNull();
  });

  it('reports an exchange that never reached the server', async () => {
    const { exchanges, fetchMock } = await renderLogin();
    const respond = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/oidc/exchange')) throw new TypeError('Failed to fetch');
      return respond ? respond(input, init) : new Response(null, { status: 500 });
    });
    savePendingLogin(VERIFIER, SERVER);

    await openLink('com.ikrive.app://oidc?code=one-time_code');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido completar el inicio de sesión con el proveedor. Vuelve a intentarlo.',
    );
    expect(exchanges()).toHaveLength(1);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it.each([
    ['absent', () => {}],
    ['expired', () => savePendingLogin(VERIFIER, SERVER, Date.now() - PENDING_TTL_MS - 1)],
    ['of another server', () => savePendingLogin(VERIFIER, 'https://other.example.com')],
  ])('ignores a link without a pending verifier: %s', async (_case, seed) => {
    const { router, fetchMock } = await renderLogin();
    seed();
    const requests = fetchMock.mock.calls.length;

    await openLink('com.ikrive.app://oidc?code=one-time_code');
    await openLink('com.ikrive.app://oidc?error=access_denied');

    expect(fetchMock).toHaveBeenCalledTimes(requests);
    expect(router.state.location.pathname).toBe('/login');
    expect(router.history.length).toBe(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it.each([
    'https://ikrive.example.com/app-login#code=abc',
    'com.ikrive.app://other?code=abc',
    'com.ikrive.app://oidc?code=abc&error=access_denied',
    'com.ikrive.app://oidc?code=a+b',
  ])('ignores a malformed link: %s', async (url) => {
    const { router, fetchMock } = await renderLogin();
    savePendingLogin(VERIFIER, SERVER);
    const pending = localStorage.getItem(PENDING_KEY);
    const requests = fetchMock.mock.calls.length;

    await openLink(url);

    expect(fetchMock).toHaveBeenCalledTimes(requests);
    expect(router.state.location.pathname).toBe('/login');
    expect(localStorage.getItem(PENDING_KEY)).toBe(pending);
  });

  it('opens the login with the error of the link', async () => {
    const { router, exchanges } = await renderLogin();
    savePendingLogin(VERIFIER, SERVER);

    await openLink('com.ikrive.app://oidc?error=account_not_linked');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya hay una cuenta con ese email. Entra con tu contraseña y vincula la cuenta del proveedor en Ajustes, desde la web.',
    );
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(exchanges()).toHaveLength(0);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('handles the launch URL once', async () => {
    const { exchanges } = await renderLogin({
      body: { user: { id: 'u1' } },
      headers: { 'set-auth-token': 'signed-token' },
    });
    savePendingLogin(VERIFIER, SERVER);

    // `appUrlOpen` and `getLaunchUrl` (or a reload of the WebView) with the same link.
    await openLink('com.ikrive.app://oidc?code=one-time_code');
    await openLink('com.ikrive.app://oidc?code=one-time_code');

    expect(await screen.findByRole('heading', { name: 'Hola, Ana' })).toBeInTheDocument();
    expect(exchanges()).toHaveLength(1);
  });
});
