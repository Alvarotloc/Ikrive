import { request as httpRequest } from 'node:http';
import { format, inspect } from 'node:util';
import { APIError } from 'better-auth';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, listenRaw, signUp, TEST_BASE_URL } from './helpers';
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

/** Control and format characters, and line and paragraph separators. */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** What follows Better Auth's prefix (date, level and, on a terminal, colors) in each entry. */
const entries = () =>
  calls.map((args) => {
    const text = format(...args);
    const rest = text.slice(text.indexOf('[Better Auth]:') + '[Better Auth]:'.length);
    const reset = '\u001b[0m';
    return (rest.startsWith(reset) ? rest.slice(reset.length) : rest).slice(1);
  });

/** Sends a JSON body over a real socket, with the headers as they are. */
const postRaw = (port: number, path: string, headers: Record<string, string>, payload: object) =>
  new Promise<number | undefined>((resolve, reject) => {
    const request = httpRequest(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
      },
      (response) => response.resume().on('end', () => resolve(response.statusCode)),
    );
    request.on('error', reject);
    // A buffer: with a string, Node would send the headers in its encoding instead of latin1.
    request.end(Buffer.from(JSON.stringify(payload)));
  });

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
    for (const message of ['visible failure', 'visible table', 'visible\nforged message']) {
      calls = [];
      const error = Object.assign(new TypeError(message), { input: 'visible\nforged property' });
      const select = vi.spyOn(db, 'select').mockImplementation(() => {
        throw error;
      });
      expect((await app.inject(signIn())).statusCode).toBe(500);
      select.mockRestore();
      const [text, ...others] = entries();
      expect(others).toEqual([]);
      expect(text).not.toMatch(UNSAFE);
      // Type, message and stack.
      expect(text?.startsWith(`Unexpected error TypeError: ${message.replace('\n', '\\n')}\\n    at `)).toBe(
        true,
      );
      expect(text).toContain('auth-console.test.ts');
      expect(text).toContain('forged property');
      expect(consoleLines()).toMatch(/ERROR/);
      expect(consoleLines()).not.toContain('# SERVER_ERROR');
    }

    // A response, whatever its message says.
    calls = [];
    vi.spyOn(db, 'select').mockImplementation(() => {
      throw new APIError('BAD_REQUEST', { message: 'visible table' });
    });
    expect((await app.inject(signIn())).statusCode).toBe(400);
    expect(calls).toEqual([]);
  });

  it('does not let a value forge a line on the other auth routes', async () => {
    const { app } = await setup();
    const { port } = await listenRaw(app);
    const path = '/api/auth/sign-in/email';
    const forged = '{"level":30,"msg":"forged"}';
    const url = 'https://x.example/';
    /** Sends it and expects a single entry with the text, whole. */
    const expectEntry = async (
      text: string,
      {
        target = path,
        headers = {},
        body = {},
      }: { target?: string; headers?: Record<string, string>; body?: object },
      status = 403,
    ) => {
      calls = [];
      expect(
        await postRaw(
          port,
          target,
          { origin: TEST_BASE_URL, ...headers },
          { ...CREDENTIALS, rememberMe: true, ...body },
        ),
        text,
      ).toBe(status);
      expect(calls.map((args) => args.length)).toEqual([1]);
      expect(entries()).toEqual([text]);
      expect(text).not.toMatch(UNSAFE);
      expect(consoleLines()).not.toMatch(/^\{/m);
    };

    const values = [
      ['\n', '\\n'],
      ['\r\n', '\\r\\n'],
      ['\u001b[31m', '\\u{1b}[31m'],
      ['\u0085', '\\u{85}'],
      ['\u2028', '\\u{2028}'],
    ] as const;
    for (const [raw, escaped] of values) {
      const text = `${url}${escaped}${forged}`;
      const value = `${url}${raw}${forged}`;
      for (const target of [path, '/api/auth/callback/../sign-in/email']) {
        await expectEntry(`Invalid callbackURL: ${text}`, {
          target: `${target}?callbackURL=${encodeURIComponent(value)}`,
        });
      }
      for (const [name, label] of [
        ['callbackURL', 'callbackURL'],
        ['redirectTo', 'redirectURL'],
        ['errorCallbackURL', 'errorCallbackURL'],
        ['newUserCallbackURL', 'newUserCallbackURL'],
      ] as const) {
        await expectEntry(`Invalid ${label}: ${text}`, { body: { [name]: value } });
      }
    }

    // Node does not let CR, LF or ESC through in a header.
    for (const [raw, escaped] of [
      ['\t', '\\t'],
      ['\u0085', '\\u{85}'],
      ['\u009b31m', '\\u{9b}31m'],
    ] as const) {
      const value = `${url}${raw}forged`;
      const text = `Invalid origin: ${url}${escaped}forged`;
      await expectEntry(text, { headers: { origin: value, cookie: 'x=1' } });
      await expectEntry(text, { headers: { origin: '', referer: value, cookie: 'x=1' } });
    }

    const fetchMetadata = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' };
    calls = [];
    await postRaw(port, path, { ...fetchMetadata, 'sec-fetch-dest': 'x\tforged\u0085' }, CREDENTIALS);
    expect(entries()).toEqual([expect.stringMatching(/^Blocked cross-site navigation.*x\\tforged\\x85/)]);
    expect(entries()[0]).not.toMatch(UNSAFE);

    // The social sign-in is closed with OIDC.
    calls = [];
    const status = await postRaw(
      port,
      '/api/auth/sign-in/social',
      { origin: TEST_BASE_URL },
      { provider: `${'x'.repeat(80)}\n${forged}` },
    );
    expect(status).toBe(404);
    if (env === OIDC_ENV) {
      expect(calls).toEqual([]);
    } else {
      expect(entries()).toEqual([expect.stringMatching(/^Provider not found\..*xxx\\n.*forged/)]);
      expect(entries()[0]).not.toMatch(UNSAFE);
    }
    await app.close();
  });

  it.each(['a thrown error', 'sign-in without the table', 'sign-up without the table'])(
    'answers an unexpected error as before: %s',
    async (kind) => {
      const { app, db } = await createTestApp({ ...env }, { fetch: createFakeIdp().fetch });
      await signUp(app);
      if (kind === 'a thrown error') {
        vi.spyOn(db, 'select').mockImplementation(() => {
          throw new Error('failure');
        });
      } else {
        db.run(sql.raw('ALTER TABLE user RENAME TO gone'));
      }
      const signUpRequest = post(
        '/api/auth/sign-up/email',
        { origin: TEST_BASE_URL },
        { ...CREDENTIALS, email: 'bob@example.com', name: 'Bob' },
      );
      const response = await app.inject(kind.startsWith('sign-up') ? signUpRequest : signIn());
      expect(response.statusCode).toBe(500);
      expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(response.body).toBe('null');
    },
  );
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

  // The router of Better Auth would write it whole to `console`, not to the logger.
  it.each<[string, (url: string) => unknown]>([
    [
      'cause, inner errors and nested properties',
      (url) =>
        Object.assign(
          new AggregateError([new Error(url)], `failed ${url}`, {
            cause: Object.assign(new Error(`cause ${url}`), { input: url }),
          }),
          { request: { url, query: Object.fromEntries(new URL(url).searchParams) } },
        ),
    ],
    [
      'stack',
      (url) => {
        const error = new Error(`first ${url}`);
        // Node writes the message in the stack when it is first read.
        expect(error.stack).toContain(url);
        error.message = 'replaced';
        return error;
      },
    ],
    ['thrown object', (url) => ({ message: url, input: url })],
    ['thrown text', (url) => url],
  ])('writes an unexpected error once and without the query: %s', async (_kind, build) => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    const url = `${idp.authorize(await jar.start(app))}&device_id=${SECRET}`;
    const select = db.select.bind(db);
    vi.spyOn(db, 'select').mockImplementation(((fields: Record<string, unknown>) => {
      if (fields && 'disabledAt' in fields) throw build(url);
      return fields ? select(fields as never) : select();
    }) as never);
    calls = [];
    const response = await jar.get(app, url);
    expect(response.headers.location).toBe('/api/auth/oidc/complete?error=provider_error');
    expect(calls).toHaveLength(1);
    expect(entries()[0]).toMatch(/^Unexpected error/);
    for (const value of new URL(url).searchParams.values()) {
      expect(consoleOutput()).not.toContain(value);
      expect(consoleOutput()).not.toContain(encodeURIComponent(value));
    }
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
