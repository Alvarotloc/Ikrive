import { createHash } from 'node:crypto';
import { inspect } from 'node:util';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../src/db/schema';
import { listenRaw, signUp, TEST_BASE_URL } from './helpers';
import {
  APP_ORIGIN,
  appErrorUrl,
  authRows,
  CookieJar,
  codeOf,
  createOidcApp,
  errorUrl,
  exchange,
  type FakeIdp,
  pkce,
  type TestApp,
  type TestDb,
} from './oidc-provider';

const COMPLETE_PATH = '/api/auth/oidc/complete';
const EXCHANGE_PATH = '/api/auth/oidc/exchange';
const APP_PAGE = `${TEST_BASE_URL}/app-login#code=`;

const verificationRows = (db: TestDb) => db.select().from(schema.verification).all();
const appCodes = (db: TestDb) =>
  verificationRows(db).filter(({ identifier }) => identifier.startsWith('oidc-app:'));

const me = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/me', headers });

/**
 * The login of the app in a browser, recording every redirect on the way and the session tokens that the
 * browser got (signed, as in the cookie).
 */
async function walk(app: TestApp, idp: FakeIdp, challenge: string, jar = new CookieJar()) {
  const locations = [await jar.startApp(app, challenge)];
  const sessionTokens: string[] = [];
  let next = idp.authorize(locations[0] ?? '');
  locations.push(next);
  for (let hops = 0; hops < 5; hops++) {
    const response = await jar.get(app, next);
    expect(response.statusCode).toBe(302);
    const token = response.cookies.find(({ name }) => name.endsWith('.session_token'))?.value;
    if (token) sessionTokens.push(token);
    next = String(response.headers.location);
    locations.push(next);
    if (!new URL(next).pathname.startsWith('/api/')) return { page: next, locations, jar, sessionTokens };
  }
  throw new Error('Too many redirects');
}

/** A login of the app that went well: its code and its verifier. */
async function appLogin(app: TestApp, idp: FakeIdp) {
  const { verifier, challenge } = pkce();
  const page = await new CookieJar().loginApp(app, idp, challenge);
  expect(page.startsWith(APP_PAGE)).toBe(true);
  return { code: codeOf(page), verifier, challenge };
}

/** A login of the app whose callback went well: where the callback sends the browser (`complete?done=…`). */
async function appCallback(app: TestApp, idp: FakeIdp, jar: CookieJar, challenge = pkce().challenge) {
  const callback = await jar.get(app, idp.authorize(await jar.startApp(app, challenge)));
  expect(callback.statusCode).toBe(302);
  const location = new URL(String(callback.headers.location));
  expect(location.pathname).toBe(COMPLETE_PATH);
  return location;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('login of the app', () => {
  it('hands a one-time code to the app and exchanges it', async () => {
    const { app, db, idp } = await createOidcApp();
    const { verifier, challenge } = pkce();
    const { page, locations, jar, sessionTokens } = await walk(app, idp, challenge);
    expect(page).toMatch(/^http:\/\/localhost:3000\/app-login#code=[\w-]{43}$/);
    const code = codeOf(page);

    // The browser is left without a session, in the database and in its cookies.
    const user = authRows(db).users[0];
    expect(authRows(db).sessions).toEqual([]);
    expect(jar.name('session_token')).toBeUndefined();
    expect(jar.name('oidc_flow')).toBeUndefined();

    const response = await exchange(app, { code, codeVerifier: verifier });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ user: { id: user?.id } });
    const token = String(response.headers['set-auth-token']);
    expect(token.length).toBeGreaterThan(20);
    expect(response.headers['access-control-allow-origin']).toBe(APP_ORIGIN);
    expect(String(response.headers['access-control-expose-headers'])).toContain('set-auth-token');
    expect(authRows(db).sessions).toMatchObject([{ userId: user?.id, token: token.split('.')[0] }]);

    // Neither the session of the browser nor that of the app went through a URL.
    const [browserToken = ''] = sessionTokens.map((value) => value.split('.')[0] ?? '');
    expect(browserToken.length).toBeGreaterThan(20);
    for (const location of locations) {
      expect(location).not.toContain(browserToken);
      expect(location).not.toContain(token.split('.')[0]);
      expect(decodeURIComponent(location)).not.toContain(token.split('.')[0]);
    }
    expect(locations.filter((location) => location.includes(code))).toEqual([page]);

    const authorization = `Bearer ${token}`;
    expect((await me(app, { authorization })).json()).toMatchObject({ id: user?.id });
    const signOut = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { authorization, origin: APP_ORIGIN },
    });
    expect(signOut.statusCode).toBe(200);
    expect((await me(app, { authorization })).statusCode).toBe(401);
  });

  it('signs the browser out of the session it had', async () => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    expect((await jar.login(app, idp)).startsWith(TEST_BASE_URL)).toBe(true);
    const { challenge } = pkce();
    const { page } = await walk(app, idp, challenge, jar);
    expect(page.startsWith(APP_PAGE)).toBe(true);
    expect(jar.name('session_token')).toBeUndefined();
    // Only the session of this flow is deleted: the earlier one is left without its cookie.
    expect(authRows(db).sessions).toHaveLength(1);
  });

  it.each<[string, Record<string, string>]>([
    ['access_denied', { error: 'access_denied', error_description: 'evil text' }],
    ['provider_error', { error: 'whatever', error_description: 'evil text' }],
  ])('returns errors in the fragment: %s %j', async (code, params) => {
    const { app, db } = await createOidcApp();
    const jar = new CookieJar();
    const state = new URL(await jar.startApp(app, pkce().challenge)).searchParams.get('state') ?? '';
    const page = await jar.land(app, `/api/auth/callback/oidc?${new URLSearchParams({ state, ...params })}`);
    expect(page).toBe(appErrorUrl(code));
    expect(authRows(db).users).toEqual([]);
  });

  it('returns errors in the fragment: provider_unavailable', async () => {
    const { app, db } = await createOidcApp({}, { prepare: (idp) => idp.failing.set('discovery', 503) });
    const jar = new CookieJar();
    const response = await jar.get(app, `/api/auth/oidc/login?client=app&code_challenge=${pkce().challenge}`);
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(appErrorUrl('provider_unavailable'));
    expect(jar.cookies.size).toBe(0);
    expect(verificationRows(db)).toEqual([]);
  });

  it('returns errors in the fragment: account_not_linked', async () => {
    const { app, db, idp } = await createOidcApp();
    await signUp(app, 'grace@example.com');
    const before = authRows(db);
    expect(await new CookieJar().loginApp(app, idp, pkce().challenge)).toBe(
      appErrorUrl('account_not_linked'),
    );
    expect(authRows(db)).toEqual(before);
    expect(appCodes(db)).toEqual([]);
  });

  it.each([
    'client=desktop',
    'client=app',
    'client=app&code_challenge=',
    `client=app&code_challenge=${'a'.repeat(42)}`,
    `client=app&code_challenge=${'a'.repeat(44)}`,
    `client=app&code_challenge=${'a'.repeat(43)}&code_challenge=${'a'.repeat(43)}`,
    `client=app&code_challenge=${'a'.repeat(42)}%2B`,
    `client=app&code_challenge=${'a'.repeat(42)}=`,
    `client=app&code_challenge=${'a'.repeat(42)}.`,
    `client=app&client=app&code_challenge=${'a'.repeat(43)}`,
  ])('rejects an invalid start: %s', async (query) => {
    const { app, db } = await createOidcApp();
    const response = await app.inject({ method: 'GET', url: `/api/auth/oidc/login?${query}` });
    expect(response.statusCode).toBe(400);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
    expect(verificationRows(db)).toEqual([]);
  });
});

describe('exchange', () => {
  it('rejects an unknown, used, expired or foreign code', async () => {
    const { app, db, idp } = await createOidcApp();
    const invalid = { code: 'INVALID_CODE' };

    const unknown = await exchange(app, { code: 'x'.repeat(43), codeVerifier: pkce().verifier });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toMatchObject(invalid);

    // Used.
    const used = await appLogin(app, idp);
    expect((await exchange(app, { code: used.code, codeVerifier: used.verifier })).statusCode).toBe(200);
    const again = await exchange(app, { code: used.code, codeVerifier: used.verifier });
    expect(again.statusCode).toBe(400);
    expect(again.json()).toMatchObject(invalid);

    // Expired.
    const expired = await appLogin(app, idp);
    db.update(schema.verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(sql`${schema.verification.identifier} LIKE 'oidc-app:%'`)
      .run();
    const late = await exchange(app, { code: expired.code, codeVerifier: expired.verifier });
    expect(late.json()).toMatchObject(invalid);

    // With another verifier: after it, the right one is no use either.
    const foreign = await appLogin(app, idp);
    const wrong = await exchange(app, { code: foreign.code, codeVerifier: pkce().verifier });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json()).toMatchObject(invalid);
    const right = await exchange(app, { code: foreign.code, codeVerifier: foreign.verifier });
    expect(right.json()).toMatchObject(invalid);

    // The verifier whose hash is not the challenge, but the challenge itself.
    const challengeAsVerifier = await appLogin(app, idp);
    const answer = await exchange(app, {
      code: challengeAsVerifier.code,
      codeVerifier: challengeAsVerifier.challenge,
    });
    expect(answer.json()).toMatchObject(invalid);

    expect(authRows(db).sessions).toHaveLength(1);
    expect(appCodes(db)).toEqual([]);

    // Two exchanges at once create a single session.
    const twice = await appLogin(app, idp);
    const both = await Promise.all([
      exchange(app, { code: twice.code, codeVerifier: twice.verifier }),
      exchange(app, { code: twice.code, codeVerifier: twice.verifier }),
    ]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400]);
    expect(authRows(db).sessions).toHaveLength(2);
  });

  it('stores only the hash of the code', async () => {
    const { app, db, idp } = await createOidcApp();
    const { verifier, challenge } = pkce();
    const page = await new CookieJar().loginApp(app, idp, challenge);
    const code = codeOf(page);
    const [row] = appCodes(db);
    expect(row?.identifier).toBe(`oidc-app:${createHash('sha256').update(code).digest('base64url')}`);
    expect(JSON.parse(row?.value ?? '{}')).toEqual({ userId: authRows(db).users[0]?.id, challenge });
    expect(row?.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 2 * 60_000);
    expect(row?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
    expect(JSON.stringify(verificationRows(db))).not.toContain(code);
    expect(JSON.stringify(verificationRows(db))).not.toContain(verifier);
  });

  it('rejects a user disabled before the exchange', async () => {
    const { app, db, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    db.update(schema.user).set({ disabledAt: new Date() }).run();
    const response = await exchange(app, { code, codeVerifier: verifier });
    expect(response.statusCode).toBe(403);
    expect(response.headers['set-auth-token']).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(authRows(db).sessions).toEqual([]);
  });

  it('rejects a user deleted before the exchange', async () => {
    const { app, db, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    db.delete(schema.user).run();
    const response = await exchange(app, { code, codeVerifier: verifier });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'INVALID_CODE' });
    expect(authRows(db).sessions).toEqual([]);
  });

  it.each<[string, Record<string, string>]>([
    ['another origin', { origin: 'https://evil.example' }],
    ['the origin null', { origin: 'null' }],
    ['another origin with a cookie', { origin: 'https://evil.example', cookie: 'x=1' }],
    ['no origin with a cookie', { cookie: 'x=1' }],
  ])('rejects an exchange from an untrusted origin: %s', async (_name, headers) => {
    const { app, db, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    const response = await exchange(app, { code, codeVerifier: verifier }, headers);
    expect(response.statusCode).toBe(403);
    expect(response.headers['set-auth-token']).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(authRows(db).sessions).toEqual([]);
    // The code was not used up.
    expect((await exchange(app, { code, codeVerifier: verifier })).statusCode).toBe(200);
  });

  it('accepts an exchange without an origin and without cookies', async () => {
    const { app, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    expect((await exchange(app, { code, codeVerifier: verifier }, {})).statusCode).toBe(200);
  });

  it('accepts only a JSON body', async () => {
    const { app, db, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    const json = JSON.stringify({ code, codeVerifier: verifier });
    const send = (contentType: string, payload: string) =>
      app.inject({
        method: 'POST',
        url: EXCHANGE_PATH,
        headers: { origin: APP_ORIGIN, 'content-type': contentType },
        payload,
      });

    expect((await send('text/plain', json)).statusCode).toBe(415);
    expect(
      (
        await send(
          'application/x-www-form-urlencoded',
          new URLSearchParams({ code, codeVerifier: verifier }).toString(),
        )
      ).statusCode,
    ).toBe(415);
    const cut = await send('application/json', json.slice(0, -2));
    expect(cut.statusCode).toBe(400);
    expect(cut.headers['content-type']).toContain('application/problem+json');
    expect(authRows(db).sessions).toEqual([]);
    expect(appCodes(db)).toHaveLength(1);
    expect((await send('application/json', json)).statusCode).toBe(200);
  });

  it('keeps the code usable after a malformed exchange', async () => {
    const { app, db, idp } = await createOidcApp();
    const { code, verifier } = await appLogin(app, idp);
    for (const payload of [
      {},
      { code },
      { codeVerifier: verifier },
      { code, codeVerifier: verifier.slice(0, 42) },
      { code, codeVerifier: verifier.repeat(4).slice(0, 129) },
      { code: [code], codeVerifier: verifier },
      { code, codeVerifier: 7 },
      { code: '', codeVerifier: verifier },
    ]) {
      const response = await exchange(app, payload);
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.headers['set-auth-token']).toBeUndefined();
    }
    expect(authRows(db).sessions).toEqual([]);
    expect((await exchange(app, { code, codeVerifier: verifier })).statusCode).toBe(200);
  });
});

describe('end of the flow of the app', () => {
  it('issues no code outside its flow', async () => {
    const { app, db, idp } = await createOidcApp();
    const complete = (jar: CookieJar, query: string) => jar.land(app, `${COMPLETE_PATH}${query}`);

    // Without the cookie of the flow, with its `done`.
    const started = new CookieJar();
    const done = await appCallback(app, idp, started);
    const withoutCookie = new CookieJar();
    const sessionName = started.name('session_token') ?? '';
    withoutCookie.cookies.set(sessionName, started.cookies.get(sessionName) ?? '');
    expect(await complete(withoutCookie, done.search)).toBe(errorUrl('flow_expired'));

    // With a forged cookie: another challenge with the signature of the original.
    const forged = new CookieJar();
    const forgedDone = await appCallback(app, idp, forged);
    const flowName = forged.name('oidc_flow') ?? '';
    const original = decodeURIComponent(forged.cookies.get(flowName) ?? '');
    const flow = JSON.parse(original.slice(0, original.lastIndexOf('.')));
    const signature = original.slice(original.lastIndexOf('.'));
    forged.cookies.set(
      flowName,
      encodeURIComponent(`${JSON.stringify({ ...flow, challenge: pkce().challenge })}${signature}`),
    );
    expect(await complete(forged, forgedDone.search)).toBe(errorUrl('flow_expired'));

    // With the cookie: `done` missing, repeated, of another flow or made up.
    const jar = new CookieJar();
    const other = await appCallback(app, idp, jar);
    jar.cookies.delete(jar.name('oidc_flow') ?? '');
    const right = (await appCallback(app, idp, jar)).searchParams.get('done') ?? '';
    const cookies = new Map(jar.cookies);
    const restore = () => {
      jar.cookies.clear();
      for (const [name, value] of cookies) jar.cookies.set(name, value);
    };
    for (const query of [
      '',
      `?done=${right}&done=${right}`,
      other.search,
      `?done=${'A'.repeat(43)}`,
      '?done=',
    ]) {
      restore();
      expect(await complete(jar, query), query).toBe(appErrorUrl('flow_expired'));
    }

    // With its `done`, but without a session or with one from before the start.
    restore();
    jar.cookies.delete(jar.name('session_token') ?? '');
    expect(await complete(jar, `?done=${right}`)).toBe(appErrorUrl('flow_expired'));
    restore();
    db.update(schema.session)
      .set({ createdAt: new Date(Date.now() - 60_000) })
      .run();
    expect(await complete(jar, `?done=${right}`)).toBe(appErrorUrl('flow_expired'));

    expect(appCodes(db)).toEqual([]);
  });

  it('issues no code for a session of another login', async () => {
    const { app, db } = await createOidcApp();
    await signUp(app, 'victim@example.com');
    // A link starts the flow of the app with the challenge of somebody else in the browser of the victim...
    const jar = new CookieJar();
    await jar.startApp(app, pkce().challenge);
    // ...which then signs in with its password, and opens another link to `complete`.
    await jar.signIn(app, 'victim@example.com');
    for (const query of ['', `?done=${'A'.repeat(43)}`]) {
      const cookies = new Map(jar.cookies);
      expect(await jar.land(app, `${COMPLETE_PATH}${query}`)).toBe(appErrorUrl('flow_expired'));
      for (const [name, value] of cookies) jar.cookies.set(name, value);
    }
    expect(appCodes(db)).toEqual([]);
    expect((await me(app, { cookie: jar.header() })).statusCode).toBe(200);
  });
});

describe('logs of the app', () => {
  it('never logs the code, the verifier or the token', async () => {
    const lines: string[] = [];
    const { app, db, idp } = await createOidcApp(
      { LOG_LEVEL: 'trace' },
      { logStream: { write: (line: string) => lines.push(line) } },
    );
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const secrets: string[] = [];

    // The whole flow, with the `done` of the callback and the session of the browser.
    const { verifier, challenge } = pkce();
    const { page, locations, sessionTokens } = await walk(app, idp, challenge);
    const code = codeOf(page);
    expect(sessionTokens).toHaveLength(1);
    secrets.push(...sessionTokens, ...sessionTokens.map((value) => value.split('.')[0] ?? ''));
    const done = locations.map((location) => new URL(location).searchParams.get('done')).find(Boolean) ?? '';
    expect(done).not.toBe('');
    secrets.push(code, verifier, challenge, done);
    // The session of the browser, deleted at the end of the flow, is not in the database any more.
    expect(authRows(db).sessions).toEqual([]);

    // Malformed exchanges, with the secrets in every place.
    const { send } = await listenRaw(app);
    const json = JSON.stringify({ code, codeVerifier: verifier });
    const post = (path: string, body: string, headers: Record<string, string> = {}) =>
      send(path, {
        method: 'POST',
        headers: { origin: APP_ORIGIN, 'content-type': 'application/json', ...headers },
        body,
      });
    await post(EXCHANGE_PATH, json.slice(0, -2));
    await post(EXCHANGE_PATH, JSON.stringify({ [code]: verifier, [verifier]: code }));
    await post(EXCHANGE_PATH, JSON.stringify({ code: [code], codeVerifier: { [verifier]: 1 } }));
    await post(`${EXCHANGE_PATH}?code=${code}&codeVerifier=${verifier}`, '{}');
    await post(EXCHANGE_PATH, json, { host: 'a b' });
    await post(`http://localhost${EXCHANGE_PATH}?code=${code}`, json.slice(0, -1));
    await post(`/%61pi/auth/oidc/exchange?code=${code}`, json.slice(0, -1));
    await post(`/%61pi/auth/../../api/auth/oidc/exchange?v=${verifier}`, `{"code":"${code}"`);
    await post(EXCHANGE_PATH, json, { 'content-type': 'text/plain' });

    // The exchange that works, whose token must not be logged either.
    const exchanged = await post(EXCHANGE_PATH, json);
    expect(exchanged.status).toBe(200);
    const token = String(exchanged.headers['set-auth-token']);
    secrets.push(token, token.split('.')[0] ?? '');

    // A clash with the unique index in the flow of the app.
    db.run(sql.raw('DELETE FROM user'));
    db.run(
      sql.raw(`CREATE TRIGGER clash BEFORE INSERT ON account WHEN NEW.provider_id = 'oidc' BEGIN
        INSERT INTO account (id, provider_id, account_id, user_id, created_at, updated_at)
        SELECT 'clash', NEW.provider_id, NEW.account_id, id, 1, 1 FROM user LIMIT 1; END`),
    );
    await signUp(app, 'owner@example.com');
    const clash = pkce();
    const clashed = await walk(app, idp, clash.challenge);
    expect(clashed.page).toBe(appErrorUrl('provider_error'));
    const clashDone = clashed.locations
      .map((location) => new URL(location).searchParams.get('done'))
      .find(Boolean);
    secrets.push(clash.challenge, clash.verifier, ...(clashDone ? [clashDone] : []));
    expect(app.log.level).toBe('trace');
    await app.close();

    const printed = consoleSpies.flatMap((spy) =>
      spy.mock.calls.map((args) => args.map((arg) => inspect(arg, { depth: null })).join(' ')),
    );
    const output = [...lines, ...printed].join('\n');
    expect(output).toContain('/api/auth/oidc/exchange');
    expect(output).toContain('Unable to create OAuth user');
    for (const secret of secrets) {
      expect(secret.length).toBeGreaterThan(20);
      expect(output).not.toContain(secret);
      expect(output).not.toContain(encodeURIComponent(secret));
    }
  });
});
