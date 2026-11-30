import { format, inspect } from 'node:util';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import { CookieJar, createFakeIdp, createOidcApp, errorUrl, OIDC_ENV, SUCCESS_URL } from './oidc-provider';

/** Every value of the queries carries it. */
const SECRET = 's3cret';
const METHODS = ['error', 'warn', 'info', 'log', 'debug'] as const;

let calls: unknown[][] = [];

beforeEach(() => {
  calls = [];
  for (const method of METHODS) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      calls.push(args);
    });
  }
});
afterEach(() => vi.restoreAllMocks());

/** What was written, as the terminal shows it and with everything the arguments hold. */
const consoleLines = () => calls.map((args) => format(...args)).join('\n');
const consoleOutput = () =>
  `${consoleLines()}\n${inspect(calls, { depth: null, maxStringLength: null, showHidden: true })}`;

const MODES = [
  ['with OIDC', OIDC_ENV],
  ['without OIDC', {}],
] as const;

const post = (path: string, headers: Record<string, string> = {}, payload: object = {}) => ({
  method: 'POST' as const,
  url: path,
  headers,
  payload,
});

const CREDENTIALS = { email: 'ada@example.com', password: 'correct-horse-battery' };
const signIn = (origin = TEST_BASE_URL) =>
  // With a cookie, so that Better Auth checks the origin.
  post('/api/auth/sign-in/email', { origin, cookie: 'x=1' }, CREDENTIALS);

describe.each(MODES)('console of Better Auth on the OIDC endpoints, %s', (_mode, env) => {
  const setup = async (extra: Record<string, string> = {}) => {
    const lines: string[] = [];
    const { app } = await createTestApp(
      { ...env, ...extra },
      { fetch: createFakeIdp().fetch, logStream: { write: (line: string) => lines.push(line) } },
    );
    return { app, lines };
  };
  const callback = (query: string) => `/api/auth/callback/oidc?${query}`;

  it('hides the error without a state', async () => {
    const { app, lines } = await setup();
    expect((await app.inject(callback(`error=${SECRET}`))).statusCode).toBe(302);
    expect(consoleLines()).toMatch(/ERROR.*State not found/);
    expect(consoleOutput() + lines.join('')).not.toContain(SECRET);
  });

  it('does not let a line break forge a line', async () => {
    const { app } = await setup();
    const forged = '%7B%22level%22%3A30%2C%22msg%22%3A%22forged%22%7D';
    for (const name of ['error', 'state', 'iss', 'user', 'code']) {
      await app.inject(callback(`${name}=A%0a${forged}`));
      await app.inject(callback(`${name}=A%0d%0a${forged}`));
    }
    expect(consoleLines()).toContain('State not found');
    expect(consoleOutput()).not.toContain('forged');
    expect(consoleLines()).not.toMatch(/^\{/m);
  });

  it('hides an unknown state', async () => {
    const { app, lines } = await setup();
    await app.inject(callback(`code=${SECRET}-code&state=${SECRET}-state`));
    expect(consoleLines()).toMatch(/ERROR.*Failed to parse state/);
    // What failed: the type and the code (Better Auth leaves this error without a stack).
    expect(consoleLines()).toContain("type: 'StateError'");
    expect(consoleLines()).toContain("code: 'state_mismatch'");
    expect(consoleOutput() + lines.join('')).not.toContain(SECRET);
  });

  it('hides a message with a value of the query', async () => {
    const { app } = await setup();
    const url = encodeURIComponent(`https://${SECRET}.example/%0a`);
    const response = await app.inject(post(callback(`callbackURL=${url}`)));
    // R35 turns the 403 into a redirect when OIDC is on.
    expect(response.statusCode).toBe(env === OIDC_ENV ? 302 : 403);
    expect(consoleLines()).toMatch(/ERROR.*message not shown/);
    expect(consoleLines()).toContain('origin-check');
    expect(consoleOutput()).not.toContain(SECRET);
  });

  it('covers every way of writing the route', async () => {
    const { app } = await setup();
    for (const path of [
      '/api/auth/x/../callback/oidc',
      '/api/auth/callback/other',
      '/api/auth/%2e/callback/oidc',
    ]) {
      await app.inject(`${path}?error=${SECRET}`);
    }
    expect(consoleOutput()).not.toContain(SECRET);
  });

  it('keeps the log of the other auth routes', async () => {
    const { app } = await setup();
    const response = await app.inject(
      post(`/api/auth/sign-in/email?callbackURL=${encodeURIComponent('https://visible.example')}`, {
        origin: TEST_BASE_URL,
      }),
    );
    expect(response.statusCode).toBe(403);
    await app.inject(signIn('https://visible-origin.example'));
    expect(calls).toEqual([
      [expect.stringMatching(/^.*ERROR.*Invalid callbackURL: https:\/\/visible\.example$/)],
      [expect.stringMatching(/^.*ERROR.*Invalid origin: https:\/\/visible-origin\.example$/)],
    ]);
  });

  it('keeps the unexpected errors of the other auth routes', async () => {
    const { app, db } = await createTestApp({ ...env }, { fetch: createFakeIdp().fetch });
    await signUp(app);
    for (const message of ['visible failure', 'visible table']) {
      calls = [];
      const error = new Error(message);
      const select = vi.spyOn(db, 'select').mockImplementation(() => {
        throw error;
      });
      expect((await app.inject(signIn())).statusCode).toBe(500);
      select.mockRestore();
      expect(consoleLines()).toMatch(new RegExp(`ERROR.*${message === 'visible table' ? message : 'Error'}`));
      expect(calls.at(-1)).toEqual(['# SERVER_ERROR: ', error]);
    }
  });
});

describe('console of Better Auth during the flow', () => {
  it('hides the state of a flow opened in another browser', async () => {
    const { app, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = idp.authorize(await jar.start(app));
    const state = new URL(url).searchParams.get('state') ?? '';
    expect(await new CookieJar().land(app, url)).toBe(errorUrl('flow_expired'));
    expect(consoleLines()).toContain("code: 'state_security_mismatch'");
    expect(consoleOutput()).not.toContain(state);
    expect(await jar.land(app, url)).toBe(SUCCESS_URL);
    expect(consoleOutput()).not.toContain(state);
  });

  it('hides another issuer', async () => {
    const { app, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = new URL(idp.authorize(await jar.start(app)));
    url.searchParams.set('iss', `https://${SECRET}.example`);
    expect(await jar.land(app, url.href)).toBe(errorUrl('provider_error'));
    expect(consoleLines()).toMatch(/ERROR.*OAuth issuer mismatch/);
    expect(consoleOutput()).not.toContain(SECRET);
  });

  it('hides a user that is not JSON', async () => {
    const { app, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = `${idp.authorize(await jar.start(app))}&user=${SECRET}`;
    expect(await jar.land(app, url)).toBe(SUCCESS_URL);
    expect(consoleLines()).toMatch(/ERROR.*Error parsing JSON/);
    expect(consoleOutput()).not.toContain(SECRET);
  });

  it('says that the provider gave no email', async () => {
    const { app, idp } = await createOidcApp();
    idp.claims = { sub: 'subject-1' };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('email_missing'));
    expect(consoleLines()).toContain('Provider "oidc" did not return an email.');
  });

  // Some of these errors are written straight to `console` by the adapter.
  it.each(['verification', 'user', 'account', 'session'])(
    'hides the query without the %s table',
    async (table) => {
      const { app, db, idp } = await createOidcApp();
      const jar = new CookieJar();
      const url = new URL(idp.authorize(await jar.start(app)));
      for (const name of ['device_id', 'error_description', 'user', 'x']) url.searchParams.set(name, SECRET);
      db.run(sql.raw(`ALTER TABLE ${table} RENAME TO gone`));
      const callback = await jar.get(app, url.href);
      await jar.get(app, `/api/auth/oidc/complete?error=${SECRET}`);
      expect(callback.headers.location).toMatch(/oidc\/complete/);
      expect(consoleLines()).toContain('SqliteError');
      expect(consoleOutput()).not.toContain(SECRET);
      for (const name of ['code', 'state']) {
        expect(consoleOutput()).not.toContain(url.searchParams.get(name));
      }
    },
  );

  it.each(['failure', 'table missing'])('hides an unexpected error with the query: %s', async (kind) => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = `${idp.authorize(await jar.start(app))}&device_id=${SECRET}`;
    const select = db.select.bind(db);
    // The hook that checks the account before creating the session, outside any `catch` of the callback.
    vi.spyOn(db, 'select').mockImplementation(((fields: Record<string, unknown>) => {
      if (fields && 'disabledAt' in fields) throw Object.assign(new Error(`${kind} ${url}`), { input: url });
      return fields ? select(fields as never) : select();
    }) as never);
    const response = await jar.get(app, url);
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/api/auth/oidc/complete?error=provider_error');
    expect(consoleLines()).toMatch(/ERROR.*Unexpected error/);
    expect(consoleLines()).toContain('isDisabled');
    expect(consoleOutput()).not.toContain(SECRET);
    expect(consoleOutput()).not.toContain(new URL(url).searchParams.get('code'));
  });

  it('does not mix concurrent requests of both kinds', async () => {
    const { app, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = `${idp.authorize(await jar.start(app))}&user=${SECRET}`;
    // The callback waits for the provider, and the other request starts and ends meanwhile.
    let release = () => {};
    const token = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reached = () => {};
    const waiting = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const sign = idp.sign;
    idp.sign = async (claims) => {
      reached();
      await token;
      return sign(claims);
    };
    const callback = jar.get(app, url);
    await waiting;
    await app.inject(signIn('https://visible.example'));
    expect(consoleLines()).toContain('Invalid origin: https://visible.example');
    release();
    expect((await callback).headers.location).toContain('/api/auth/oidc/complete');
    expect(consoleLines()).toContain('Error parsing JSON');
    expect(consoleOutput()).not.toContain(SECRET);

    // Many at once, interleaved by the event loop.
    calls = [];
    await Promise.all(
      Array.from({ length: 15 }, (_, index) => [
        app.inject(`/api/auth/callback/oidc?code=x&state=${SECRET}-${index}`),
        app.inject(signIn(`https://visible-${index}.example`)),
      ]).flat(),
    );
    expect(consoleOutput()).not.toContain(SECRET);
    for (let index = 0; index < 15; index++) {
      expect(consoleLines()).toContain(`Invalid origin: https://visible-${index}.example`);
    }
  });
});
