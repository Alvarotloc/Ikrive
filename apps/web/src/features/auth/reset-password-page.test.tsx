import type { Me } from '@ikrive/shared';
import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createTestQueryClient, type MockRoutes, mockApi } from '@/test/render';
import { renderApp } from '@/test/render-app';
import { meQuery } from './queries';

const TOKEN = 'abcDEF1234567890abcDEF12';
const NEW = 'new-horse-battery-staple';
const INVALID_LINK = 'El enlace no es válido o ha caducado. Pide uno nuevo.';
const GENERIC_ERROR = 'No se ha podido completar. Vuelve a intentarlo.';

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };

/** The whole app on `/reset-password` with `hash`; `reset` answers the change of the password. */
async function renderReset(
  hash = `#token=${TOKEN}`,
  reset: MockRoutes[string] = { body: { status: true } },
  queryClient = createTestQueryClient(),
) {
  const fetchMock = mockApi({
    'GET /me': { status: 401, body: { type: 'about:blank', title: 'Unauthorized', status: 401 } },
    'GET /public/auth-config': { body: { oidc: null, passwordReset: true } },
    'POST /auth/reset-password': reset,
  });
  const rendered = await renderApp(`/reset-password${hash}`, { queryClient });
  /** The changes of password sent, in order. */
  const resets = () =>
    fetchMock.mock.calls
      .map(([input, init]) =>
        input instanceof Request ? input : new Request(new URL(String(input), location.origin), init),
      )
      .filter(({ url }) => new URL(url).pathname === '/api/auth/reset-password');
  return { ...rendered, fetchMock, resets };
}

type Rendered = Awaited<ReturnType<typeof renderReset>>;

const newPassword = () => screen.getByLabelText('Contraseña nueva');
const confirmation = () => screen.getByLabelText('Repite la contraseña nueva');

async function submit(user: Rendered['user'], next = NEW, confirm = next) {
  await user.type(newPassword(), next);
  await user.type(confirmation(), confirm);
  await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
}

function expectInvalidLink() {
  expect(screen.getByRole('alert')).toHaveTextContent(INVALID_LINK);
  expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toHaveAttribute(
    'href',
    '/forgot-password',
  );
  expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
}

describe('reset password page', () => {
  it('takes the token out of the URL and sends nothing until the password is saved', async () => {
    const { router, fetchMock } = await renderReset();

    await waitFor(() => expect(router.state.location.href).toBe('/reset-password'));
    expect(router.history.length).toBe(1);
    expect(router.history.location.href).not.toContain(TOKEN);
    for (const field of [newPassword(), confirmation()]) {
      expect(field).toHaveAttribute('autocomplete', 'new-password');
      expect(field).toHaveAttribute('type', 'password');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves the password and goes to the login, also with an old session in the cache', async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(meQuery.queryKey, me);
    const { user, router, resets } = await renderReset(undefined, undefined, queryClient);

    await submit(user);

    expect(await screen.findByText('Contraseña cambiada. Inicia sesión con la nueva.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(resets()).toHaveLength(1);
    expect(await resets()[0]?.json()).toEqual({ newPassword: NEW, token: TOKEN });
    expect(resets()[0]?.url).not.toContain(TOKEN);
  });

  it.each([
    ['no fragment', ''],
    ['an empty token', '#token='],
    ['another parameter', '#code=abc'],
  ])('says that the link is not valid: %s', async (_case, hash) => {
    const { fetchMock } = await renderReset(hash);

    expectInvalidLink();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['INVALID_TOKEN', 'USER_NOT_FOUND'])('says that the link is not valid: %s', async (code) => {
    const { user } = await renderReset(undefined, { status: 400, body: { code, message: 'Raw message' } });

    await submit(user);

    await screen.findByText(INVALID_LINK);
    expectInvalidLink();
    expect(screen.queryByText('Raw message')).not.toBeInTheDocument();
  });

  it('takes the token of another link opened in the same tab', async () => {
    const { user, router, resets } = await renderReset('');
    expectInvalidLink();

    act(() => router.history.push(`/reset-password#token=${TOKEN}`));

    expect(await screen.findByLabelText('Contraseña nueva')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await submit(user);
    await waitFor(() => expect(resets()).toHaveLength(1));
    expect(await resets()[0]?.json()).toMatchObject({ token: TOKEN });
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it.each([
    ['a short password', 'x'.repeat(7), undefined, newPassword, 'Debe tener al menos 8 caracteres.'],
    ['a long password', 'x'.repeat(129), undefined, newPassword, 'No puede superar los 128 caracteres.'],
    ['a different repetition', NEW, `${NEW}r`, confirmation, 'Las contraseñas no coinciden.'],
  ])('shows the error in its field without sending it: %s', async (_case, next, confirm, field, message) => {
    const { user, resets } = await renderReset();

    await submit(user, next, confirm);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(field()).toBeInvalid();
    expect(field()).toHaveAccessibleDescription(message);
    expect(resets()).toHaveLength(0);
  });

  it('shows a password rejected by the server in its field', async () => {
    const { user } = await renderReset(undefined, {
      status: 400,
      body: { code: 'PASSWORD_TOO_SHORT', message: 'Password too short' },
    });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La contraseña debe tener entre 8 y 128 caracteres.',
    );
    expect(newPassword()).toBeInvalid();
  });

  it.each([
    [
      'too many attempts',
      { status: 429, body: { message: 'Too many requests. Please try again later.' } },
      'Demasiados intentos. Espera un minuto y vuelve a probar.',
    ],
    ['an error of the server', { status: 500, body: { message: 'Raw message' } }, GENERIC_ERROR],
    [
      'the network',
      () => {
        throw new TypeError('Failed to fetch');
      },
      GENERIC_ERROR,
    ],
  ])('keeps the form after another error: %s', async (_case, reset, message) => {
    const { user, router } = await renderReset(undefined, reset);

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/Too many requests|Raw message|Failed to fetch/)).not.toBeInTheDocument();
    expect(newPassword()).toHaveValue(NEW);
    expect(confirmation()).toHaveValue(NEW);
    expect(screen.getByRole('button', { name: 'Guardar contraseña' })).toBeEnabled();
    expect(router.state.location.pathname).toBe('/reset-password');
  });
});
