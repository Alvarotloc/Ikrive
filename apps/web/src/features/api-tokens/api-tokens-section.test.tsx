import type { ApiToken } from '@ikrive/shared';
import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackImports } from '@/test/module-imports';
import {
  createTestQueryClient,
  type MockRoutes,
  mockApi,
  renderWithProviders,
  setServerMode,
} from '@/test/render';
import { ApiTokensSection } from './api-tokens-section';

const browser = vi.hoisted(() => ({ openInBrowser: vi.fn<(url: string) => Promise<void>>() }));
vi.mock('@/lib/native-browser', () => ({ openInBrowser: browser.openInBrowser }));
const nativeBrowser = trackImports('@/lib/native-browser', () => ({ openInBrowser: browser.openInBrowser }));

const TOKENS = '/me/api-tokens';
const VALUE = `ikv_${'a'.repeat(43)}`;
const serverError = { type: 'about:blank', title: 'Internal Server Error', status: 500 };

const homeAssistant: ApiToken = {
  id: 't1',
  name: 'Home Assistant',
  createdAt: '2026-10-26T09:00:00.000Z',
  lastUsedAt: '2026-11-02T18:30:00.000Z',
  expiresAt: null,
};
const backup: ApiToken = {
  id: 't2',
  name: 'Copia de seguridad',
  createdAt: '2026-09-01T10:00:00.000Z',
  lastUsedAt: null,
  expiresAt: '2099-01-01T00:00:00.000Z',
};
const old: ApiToken = {
  id: 't3',
  name: 'Script antiguo',
  createdAt: '2019-12-01T10:00:00.000Z',
  lastUsedAt: '2019-12-15T10:00:00.000Z',
  expiresAt: '2020-01-01T00:00:00.000Z',
};

/**
 * A server with `initial` tokens: `POST` adds one (answering `VALUE`) and `DELETE` removes it, so the list
 * refetched afterwards changes. Records every request made to the tokens API.
 */
function fakeServer(initial: ApiToken[] = []) {
  let tokens = [...initial];
  let created = 0;
  const requests: { method: string; path: string; body?: unknown }[] = [];
  const routes: MockRoutes = {
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    [`GET ${TOKENS}`]: () => {
      requests.push({ method: 'GET', path: TOKENS });
      return { body: tokens };
    },
    [`POST ${TOKENS}`]: async (request) => {
      const body = (await request.json()) as { name: string; expiresInDays?: number };
      requests.push({ method: 'POST', path: TOKENS, body });
      const token: ApiToken = {
        id: `new-${++created}`,
        name: body.name,
        createdAt: '2026-12-15T10:00:00.000Z',
        lastUsedAt: null,
        expiresAt: body.expiresInDays === undefined ? null : '2027-03-15T10:00:00.000Z',
      };
      tokens = [token, ...tokens];
      return { status: 201, body: { ...token, token: VALUE } };
    },
  };
  const remove = (id: string) => {
    requests.push({ method: 'DELETE', path: `${TOKENS}/${id}` });
    tokens = tokens.filter((token) => token.id !== id);
    return { status: 204 };
  };
  for (const token of initial) {
    routes[`DELETE ${TOKENS}/${token.id}`] = () => remove(token.id);
  }
  return {
    routes,
    requests,
    /** Declares `DELETE` for a token created during the test. */
    allowDelete: (id: string) => {
      routes[`DELETE ${TOKENS}/${id}`] = () => remove(id);
    },
    count: (method: string) => requests.filter((request) => request.method === method).length,
  };
}

const ui = (
  <>
    <Toaster />
    <ApiTokensSection />
  </>
);

function setup(routes: MockRoutes, queryClient = createTestQueryClient()) {
  const fetchMock = mockApi(routes);
  return { fetchMock, ...renderWithProviders(ui, { queryClient }) };
}

const nameField = () => screen.getByRole('textbox', { name: 'Nombre' });
const expiryField = () => screen.getByRole('combobox', { name: 'Caducidad' });
const createButton = () => screen.getByRole('button', { name: 'Crear token' });
const row = (name: string) => {
  const item = screen.getByText(name).closest('li');
  if (!item) throw new Error(`No row for ${name}`);
  return item;
};

describe('ApiTokensSection', () => {
  afterEach(() => {
    toast.dismiss();
  });

  describe('API docs link', () => {
    beforeEach(() => {
      browser.openInBrowser.mockReset().mockResolvedValue(undefined);
    });

    /** Clicks `link` and returns the event, to know whether the default navigation was cancelled. */
    const click = (link: HTMLElement) => {
      const event = createEvent.click(link);
      fireEvent(link, event);
      return event;
    };

    it('links to the API docs in a new tab on the web', async () => {
      setup(fakeServer().routes);
      await screen.findByText('Todavía no has creado ningún token.');

      const link = screen.getByRole('link', {
        name: 'Ver la documentación de la API (se abre en una pestaña nueva)',
      });
      expect(link).toHaveAttribute('href', '/api/docs');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');

      expect(click(link).defaultPrevented).toBe(false);
      expect(nativeBrowser.loaded).toBe(false);
      expect(browser.openInBrowser).not.toHaveBeenCalled();
    });

    it('opens the API docs of the configured server in the system browser in the app', async () => {
      vi.stubEnv('MODE', 'native');
      setServerMode('https://ikrive.example.com');
      setup(fakeServer().routes);

      const link = screen.getByRole('link', {
        name: 'Ver la documentación de la API (se abre en el navegador)',
      });
      expect(link).toHaveAttribute('href', 'https://ikrive.example.com/api/docs');

      expect(click(link).defaultPrevented).toBe(true);
      await waitFor(() => expect(browser.openInBrowser).toHaveBeenCalledTimes(1));
      expect(browser.openInBrowser).toHaveBeenCalledWith('https://ikrive.example.com/api/docs');
      expect(screen.queryByText('No se ha podido abrir la documentación')).not.toBeInTheDocument();
    });

    it('shows an error when the system browser cannot be opened', async () => {
      vi.stubEnv('MODE', 'native');
      setServerMode('https://ikrive.example.com');
      browser.openInBrowser.mockRejectedValue(new Error('No browser'));
      const { user } = setup(fakeServer().routes);

      await user.click(screen.getByRole('link', { name: /^Ver la documentación de la API/ }));

      expect(await screen.findByText('No se ha podido abrir la documentación')).toBeInTheDocument();
    });
  });

  describe('create', () => {
    it('offers a name and an optional expiry', async () => {
      setup(fakeServer().routes);

      expect(await screen.findByText('Todavía no has creado ningún token.')).toBeInTheDocument();
      expect(screen.getByText('Tokens de API')).toBeInTheDocument();
      expect(screen.getByText(/Authorization: Bearer/)).toHaveTextContent(
        /No da acceso a la administración ni a tu cuenta/,
      );
      expect(nameField()).toHaveValue('');
      expect(expiryField()).toHaveDisplayValue('Sin caducidad');
      expect(
        within(expiryField())
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['Sin caducidad', '30 días', '90 días', '180 días', '365 días']);
    });

    it('creates a token without expiry', async () => {
      const server = fakeServer();
      const { user } = setup(server.routes);

      await user.type(nameField(), '  Home Assistant  ');
      await user.click(createButton());

      await screen.findByRole('textbox', { name: 'Tu nuevo token' });
      const posts = server.requests.filter((request) => request.method === 'POST');
      expect(posts).toHaveLength(1);
      expect(posts[0]?.body).toEqual({ name: 'Home Assistant' });
      expect(posts[0]?.body).not.toHaveProperty('expiresInDays');
    });

    it('creates a token that expires in 90 days', async () => {
      const server = fakeServer();
      const { user } = setup(server.routes);

      await user.type(nameField(), 'Home Assistant');
      await user.selectOptions(expiryField(), '90 días');
      await user.click(createButton());

      await screen.findByRole('textbox', { name: 'Tu nuevo token' });
      expect(server.requests.filter((request) => request.method === 'POST').map((r) => r.body)).toEqual([
        { name: 'Home Assistant', expiresInDays: 90 },
      ]);
      expect(expiryField()).toHaveDisplayValue('Sin caducidad');
    });

    it('validates the name', async () => {
      const server = fakeServer();
      const { user } = setup(server.routes);
      await screen.findByText('Todavía no has creado ningún token.');

      await user.click(createButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('Este campo es obligatorio.');
      expect(nameField()).toHaveAttribute('aria-invalid', 'true');

      await user.type(nameField(), '   ');
      await user.click(createButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('Este campo es obligatorio.');

      await user.clear(nameField());
      await user.click(nameField());
      await user.paste('a'.repeat(101));
      await user.click(createButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('No puede superar los 100 caracteres.');
      expect(nameField()).toHaveAttribute('aria-invalid', 'true');

      expect(server.count('POST')).toBe(0);
    });

    it('keeps the form when creating fails', async () => {
      const server = fakeServer();
      const { user } = setup({ ...server.routes, [`POST ${TOKENS}`]: { status: 500, body: serverError } });

      await user.type(nameField(), 'Home Assistant');
      await user.selectOptions(expiryField(), '30 días');
      await user.click(createButton());

      expect(await screen.findByText('No se ha podido crear el token')).toBeInTheDocument();
      expect(nameField()).toHaveValue('Home Assistant');
      expect(expiryField()).toHaveDisplayValue('30 días');
      expect(screen.queryByRole('textbox', { name: 'Tu nuevo token' })).not.toBeInTheDocument();
    });
  });

  describe('show once', () => {
    it('shows the new token once with a copy button', async () => {
      const server = fakeServer();
      const { user } = setup(server.routes);
      // `user-event` installs its own clipboard on `navigator`: spy on it.
      const writeText = vi.spyOn(navigator.clipboard, 'writeText');
      await screen.findByText('Todavía no has creado ningún token.');
      expect(server.count('GET')).toBe(1);

      await user.type(nameField(), 'Home Assistant');
      await user.click(createButton());

      const field = await screen.findByRole('textbox', { name: 'Tu nuevo token' });
      expect(field).toHaveValue(VALUE);
      expect(field).toHaveAttribute('readonly');
      expect(field).toHaveAccessibleDescription('Cópialo ahora: no se volverá a mostrar.');
      expect(nameField()).toHaveValue('');
      await waitFor(() => expect(server.count('GET')).toBe(2));

      await user.click(screen.getByRole('button', { name: 'Copiar' }));
      expect(writeText).toHaveBeenCalledWith(VALUE);
      expect(await screen.findByText('Token copiado')).toBeInTheDocument();
    });

    it('never shows the token value in the list', async () => {
      const { user } = setup(fakeServer().routes);

      await user.type(nameField(), 'Home Assistant');
      await user.click(createButton());

      await screen.findByRole('textbox', { name: 'Tu nuevo token' });
      const item = await waitFor(() => row('Home Assistant'));
      expect(item).toHaveTextContent('Nunca usado');
      expect(item).not.toHaveTextContent(VALUE);
      expect(within(item).queryByDisplayValue(VALUE)).not.toBeInTheDocument();
    });

    it('does not show the value again after remounting', async () => {
      const server = fakeServer();
      const queryClient = createTestQueryClient();
      const { user, unmount } = setup(server.routes, queryClient);

      await user.type(nameField(), 'Home Assistant');
      await user.click(createButton());
      expect(await screen.findByRole('textbox', { name: 'Tu nuevo token' })).toHaveValue(VALUE);

      unmount();
      // Back to Settings with the same cache: the token is listed, its value is gone.
      setup(server.routes, queryClient);
      expect(await screen.findByText('Home Assistant')).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Tu nuevo token' })).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue(VALUE)).not.toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(VALUE);
    });

    it('does not keep the token value in the mutation cache after unmounting', async () => {
      const queryClient = createTestQueryClient();
      const { user, unmount } = setup(fakeServer().routes, queryClient);
      const cachedMutations = () =>
        JSON.stringify(
          queryClient
            .getMutationCache()
            .getAll()
            .map((m) => m.state),
        );

      await user.type(nameField(), 'Home Assistant');
      await user.click(createButton());
      expect(await screen.findByRole('textbox', { name: 'Tu nuevo token' })).toHaveValue(VALUE);

      unmount();
      await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
      expect(cachedMutations()).not.toContain(VALUE);
      expect(
        JSON.stringify(
          queryClient
            .getQueryCache()
            .getAll()
            .map((q) => q.state.data),
        ),
      ).not.toContain(VALUE);
    });
  });

  describe('list and revoke', () => {
    it('lists name, creation, last use and expiry', async () => {
      setup(fakeServer([homeAssistant, backup, old]).routes);

      expect(await screen.findByText('Home Assistant')).toBeInTheDocument();
      const used = row('Home Assistant');
      expect(within(used).getByText(/^Creado el .*2026/)).toBeInTheDocument();
      expect(within(used).getByText(/^Último uso: .*2026/)).toBeInTheDocument();
      expect(within(used).getByText('Sin caducidad')).toBeInTheDocument();
      expect(within(used).queryByText('Caducado')).not.toBeInTheDocument();

      const unused = row('Copia de seguridad');
      expect(within(unused).getByText('Nunca usado')).toBeInTheDocument();
      expect(within(unused).getByText(/^Caduca el .*2099/)).toBeInTheDocument();
      expect(within(unused).queryByText('Caducado')).not.toBeInTheDocument();

      const expired = row('Script antiguo');
      expect(within(expired).getByText(/^Caducó el .*20(19|20)/)).toBeInTheDocument();
      expect(within(expired).getByText('Caducado')).toBeInTheDocument();
    });

    it('shows an empty state', async () => {
      setup(fakeServer().routes);

      expect(await screen.findByText('Todavía no has creado ningún token.')).toBeInTheDocument();
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    });

    it('shows an error inside the card when the list fails', async () => {
      setup({ ...fakeServer().routes, [`GET ${TOKENS}`]: { status: 500, body: serverError } });

      expect(await screen.findByText('No se han podido cargar los tokens')).toBeInTheDocument();
      expect(nameField()).toBeEnabled();
      expect(createButton()).toBeEnabled();
    });

    it('revokes a token after confirming', async () => {
      const server = fakeServer([homeAssistant, backup]);
      const { user } = setup(server.routes);
      await screen.findByText('Home Assistant');

      await user.click(within(row('Home Assistant')).getByRole('button', { name: 'Revocar' }));
      let dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByRole('heading')).toHaveTextContent('¿Revocar el token «Home Assistant»?');
      expect(dialog).toHaveTextContent('dejarán de funcionar al momento');
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(server.count('DELETE')).toBe(0);

      await user.click(within(row('Home Assistant')).getByRole('button', { name: 'Revocar' }));
      dialog = screen.getByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Revocar' }));

      expect(await screen.findByText('Token revocado')).toBeInTheDocument();
      expect(server.requests.filter((request) => request.method === 'DELETE')).toEqual([
        { method: 'DELETE', path: `${TOKENS}/t1` },
      ]);
      await waitFor(() => expect(screen.queryByText('Home Assistant')).not.toBeInTheDocument());
      expect(server.count('GET')).toBe(2);
      expect(screen.getByText('Copia de seguridad')).toBeInTheDocument();
    });

    it('keeps the token when revoking fails', async () => {
      const server = fakeServer([homeAssistant]);
      const { user } = setup({
        ...server.routes,
        [`DELETE ${TOKENS}/t1`]: { status: 500, body: serverError },
      });
      await screen.findByText('Home Assistant');

      await user.click(within(row('Home Assistant')).getByRole('button', { name: 'Revocar' }));
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revocar' }));

      expect(await screen.findByText('No se ha podido revocar el token')).toBeInTheDocument();
      expect(screen.getByText('Home Assistant')).toBeInTheDocument();
      expect(screen.queryByText('Token revocado')).not.toBeInTheDocument();
    });

    it('hides the new value when its token is revoked', async () => {
      const server = fakeServer([homeAssistant]);
      server.allowDelete('new-1');
      const { user } = setup(server.routes);
      await screen.findByText('Home Assistant');

      await user.type(nameField(), 'Script nuevo');
      await user.click(createButton());
      expect(await screen.findByRole('textbox', { name: 'Tu nuevo token' })).toHaveValue(VALUE);
      await screen.findByText('Script nuevo');

      // Revoking another token keeps the value on screen.
      await user.click(within(row('Home Assistant')).getByRole('button', { name: 'Revocar' }));
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revocar' }));
      await waitFor(() => expect(screen.queryByText('Home Assistant')).not.toBeInTheDocument());
      expect(screen.getByRole('textbox', { name: 'Tu nuevo token' })).toHaveValue(VALUE);

      await user.click(within(row('Script nuevo')).getByRole('button', { name: 'Revocar' }));
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revocar' }));
      await waitFor(() =>
        expect(screen.queryByRole('textbox', { name: 'Tu nuevo token' })).not.toBeInTheDocument(),
      );
      expect(server.requests.filter((request) => request.method === 'DELETE').map((r) => r.path)).toEqual([
        `${TOKENS}/t1`,
        `${TOKENS}/new-1`,
      ]);
    });
  });
});
