import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/render';
import { renderApp } from '@/test/render-app';

const navigation = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('@/lib/external-navigation', () => ({ goTo: navigation.goTo }));

const WARNING = 'Si no has iniciado tú este inicio de sesión en la app, cierra esta página.';

/** `/app-login` with `hash`: a public page, it makes no request. */
async function renderAppLogin(hash: string) {
  const fetchMock = mockApi({});
  const rendered = await renderApp(`/app-login${hash}`);
  return { ...rendered, fetchMock };
}

describe('app-login page', () => {
  afterEach(() => {
    navigation.goTo.mockReset();
  });

  it('asks for a tap before opening the app', async () => {
    const { router, fetchMock } = await renderAppLogin('#code=abc_DEF-123');

    expect(await screen.findByText(WARNING)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir la app' })).toHaveAttribute(
      'href',
      'com.ikrive.app://oidc?code=abc_DEF-123',
    );
    expect(router.state.location.pathname).toBe('/app-login');
    expect(navigation.goTo).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('removes the fragment', async () => {
    const { router } = await renderAppLogin('#code=abc');

    await waitFor(() => expect(router.state.location.hash).toBe(''));
    expect(router.history.length).toBe(1);
    expect(screen.getByRole('link', { name: 'Abrir la app' })).toHaveAttribute(
      'href',
      'com.ikrive.app://oidc?code=abc',
    );
  });

  it.each([
    [
      'account_not_linked',
      'account_not_linked',
      'Ya hay una cuenta con ese email. Entra con tu contraseña y vincula la cuenta del proveedor en Ajustes, desde la web.',
    ],
    [
      'nope',
      'provider_error',
      'No se ha podido completar el inicio de sesión con el proveedor. Vuelve a intentarlo.',
    ],
  ])('links back to the app with the error: %s', async (value, code, message) => {
    const { router } = await renderAppLogin(`#error=${value}`);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('alert')).not.toHaveTextContent(value);
    expect(screen.getByRole('link', { name: 'Volver a la app' })).toHaveAttribute(
      'href',
      `com.ikrive.app://oidc?error=${code}`,
    );
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir la app' })).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.hash).toBe(''));
  });

  it.each([
    ['no fragment', ''],
    ['an empty code', '#code='],
    ['another parameter', '#foo=1'],
  ])('shows no app link without a valid fragment: %s', async (_case, hash) => {
    await renderAppLogin(hash);

    expect(await screen.findByText('Puedes cerrar esta página.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });
});
