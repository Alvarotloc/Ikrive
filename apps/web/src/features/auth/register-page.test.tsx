import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '@/test/render';
import { renderApp } from '@/test/render-app';

describe('register page', () => {
  it.each([
    [7, 'Debe tener al menos 8 caracteres.'],
    [129, 'No puede superar los 128 caracteres.'],
  ])('rejects a password of %i characters without sending it', async (length, message) => {
    const fetchMock = mockApi({
      'GET /me': { status: 401, body: { type: 'about:blank', title: 'Unauthorized', status: 401 } },
    });
    const { user } = await renderApp('/register');

    await user.type(await screen.findByLabelText('Nombre'), 'Ana');
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'x'.repeat(length));
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Contraseña')).toBeInvalid();
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes('/auth/sign-up'))).toHaveLength(0);
  });
});
