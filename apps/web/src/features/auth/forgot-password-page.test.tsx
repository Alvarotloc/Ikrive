import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { type MockResponse, type MockRoutes, mockApi } from '@/test/render';
import { renderApp } from '@/test/render-app';

const SENT =
  'Si hay una cuenta con contraseña para ese correo, recibirás un enlace para elegir una nueva. Caduca en 1 hora. Si no llega, mira en spam. Puedes tener hasta 3 enlaces a la vez.';
const accepted: MockResponse = { body: { status: true, message: 'If this email exists…' } };

/** The whole app on `/forgot-password`, without a session; `request` answers the request of the link. */
async function renderForgot(request: MockRoutes[string] = accepted) {
  const fetchMock = mockApi({
    'GET /me': { status: 401, body: { type: 'about:blank', title: 'Unauthorized', status: 401 } },
    'GET /public/auth-config': { body: { oidc: null, passwordReset: true } },
    'POST /auth/request-password-reset': request,
  });
  const rendered = await renderApp('/forgot-password');
  /** The requests of a link, in order. */
  const requests = () =>
    fetchMock.mock.calls
      .map(([input, init]) =>
        input instanceof Request ? input : new Request(new URL(String(input), location.origin), init),
      )
      .filter(({ url }) => new URL(url).pathname === '/api/auth/request-password-reset');
  return { ...rendered, requests };
}

const submitButton = () => screen.getByRole('button', { name: 'Enviar enlace' });

describe('forgot password page', () => {
  it('sends the email and shows the notice that does not tell whether the account exists', async () => {
    let respond = (_response: MockResponse) => {};
    const { user, requests } = await renderForgot(
      () =>
        new Promise<MockResponse>((resolve) => {
          respond = resolve;
        }),
    );
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(submitButton());

    await waitFor(() => expect(requests()).toHaveLength(1));
    expect(await requests()[0]?.json()).toEqual({ email: 'ana@example.com' });
    expect(submitButton()).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    respond(accepted);

    expect(await screen.findByRole('status')).toHaveTextContent(SENT);
    // The notice replaces the form.
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Volver a iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it.each([
    ['a server without SMTP', 404, 'Este servidor no puede enviar correos. Pide ayuda a su administrador.'],
    ['too many attempts', 429, 'Demasiados intentos. Espera un minuto y vuelve a probar.'],
  ])('shows a translated error: %s', async (_case, status, message) => {
    const { user } = await renderForgot({ status, body: { message: 'Raw message' } });
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText('Raw message')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('ana@example.com');
    expect(submitButton()).toBeEnabled();
  });

  it('shows an unexpected error in English', async () => {
    await i18n.changeLanguage('en');
    const { user } = await renderForgot({ status: 500, body: { message: 'Raw message' } });
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
    expect(screen.queryByText('Raw message')).not.toBeInTheDocument();
  });

  it('shows an error when the network fails', async () => {
    const { user } = await renderForgot(() => {
      throw new TypeError('Failed to fetch');
    });
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido completar. Vuelve a intentarlo.',
    );
    expect(submitButton()).toBeEnabled();
  });

  it('does not send an email that is not valid', async () => {
    const { user, requests } = await renderForgot();
    await user.type(await screen.findByLabelText('Email'), 'ana');
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInvalid();
    expect(requests()).toHaveLength(0);
  });
});
