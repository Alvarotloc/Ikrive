import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema';
import { signUp, TEST_BASE_URL } from './helpers';
import {
  authRows,
  CLIENT_ID,
  CookieJar,
  codeOf,
  createOidcApp,
  errorUrl,
  exchange,
  type FakeIdp,
  LINKED_URL,
  linkErrorUrl,
  pkce,
  SUCCESS_URL,
  type TestApp,
  type TestDb,
} from './oidc-provider';

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct-horse-battery';
const IDENTITY = { sub: 'subject-ada', email: EMAIL, email_verified: true, name: 'Ada' };
const COMPLETE_PATH = '/api/auth/oidc/complete';

const oidcAccounts = (db: TestDb) => authRows(db).accounts.filter(({ providerId }) => providerId === 'oidc');
const userByEmail = (db: TestDb, email: string) =>
  db.select().from(schema.user).where(eq(schema.user.email, email)).get();
const verificationRows = (db: TestDb) => db.select().from(schema.verification).all();

const passwordStatus = async (app: TestApp, email = EMAIL) =>
  (
    await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: TEST_BASE_URL },
      payload: { email, password: PASSWORD },
    })
  ).statusCode;

const me = (app: TestApp, jar: CookieJar) =>
  app.inject({ method: 'GET', url: '/api/me', headers: { cookie: jar.header() } });

/** An app with a local user with a password, signed in in `jar`, and a provider that knows its email. */
async function createLinkApp(env: Record<string, string> = {}, prepare?: (idp: FakeIdp) => unknown) {
  const testApp = await createOidcApp(env, { prepare });
  await signUp(testApp.app, EMAIL);
  testApp.idp.claims = { ...IDENTITY };
  const jar = new CookieJar();
  await jar.signIn(testApp.app, EMAIL);
  return { ...testApp, jar };
}

/** A link whose callback went well: returns where the callback sends the browser (`complete?done=…`). */
async function linkedCallback(app: TestApp, idp: FakeIdp, jar: CookieJar) {
  const callback = await jar.get(app, idp.authorize(await jar.startLink(app)));
  expect(callback.statusCode).toBe(302);
  const location = new URL(String(callback.headers.location));
  expect(location.pathname).toBe(COMPLETE_PATH);
  return location;
}

/** Every value of every table, to look for what must not be stored. */
function everyValue(db: TestDb): string {
  const tables = db.all<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
  );
  return tables.map(({ name }) => JSON.stringify(db.all(sql.raw(`SELECT * FROM "${name}"`)))).join('\n');
}

describe('explicit link', () => {
  it('starts the link flow from a cookie session', async () => {
    const { app, db, jar } = await createLinkApp();
    db.delete(schema.verification).run();
    const response = await jar.post(app, '/api/auth/oidc/link');
    expect(response.statusCode).toBe(200);
    const url = new URL((response.json() as { url: string }).url);
    expect(`${url.origin}${url.pathname}`).toBe('https://id.example.com/app/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tenant: '1',
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: `${TEST_BASE_URL}/api/auth/callback/oidc`,
      scope: 'openid profile email',
      state: expect.stringMatching(/^.{32}$/),
      nonce: expect.stringMatching(/^.{32}$/),
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge_method: 'S256',
    });
    expect(response.headers.location).toBeUndefined();
    const flowCookie = [response.headers['set-cookie']].flat().find((line) => line?.includes('oidc_flow'));
    expect(flowCookie).toMatch(/HttpOnly/);
    expect(flowCookie).toMatch(/SameSite=Lax/);
    expect(flowCookie).toMatch(/Max-Age=600/);
    expect(jar.name('state')).toBeDefined();
    // The state is tied to the user that asked for it.
    const [state] = verificationRows(db);
    expect(JSON.parse(state?.value ?? '{}')).toMatchObject({
      link: { userId: userByEmail(db, EMAIL)?.id, email: EMAIL },
    });
    // With an empty body too.
    expect((await jar.post(app, '/api/auth/oidc/link', { payload: {} })).statusCode).toBe(200);
  });

  it('ignores the destinations of the body', async () => {
    const { app, db, idp, jar } = await createLinkApp();
    db.delete(schema.verification).run();
    // A trusted one: accepted, and ignored.
    const evil = `${TEST_BASE_URL}/evil`;
    const body = { callbackURL: evil, errorCallbackURL: evil, newUserCallbackURL: evil, foo: 1 };
    const response = await jar.post(app, '/api/auth/oidc/link', { payload: body });
    expect(response.statusCode).toBe(200);
    const [state] = verificationRows(db);
    const stored = JSON.parse(state?.value ?? '{}');
    expect(stored.callbackURL).toMatch(
      /^http:\/\/localhost:3000\/api\/auth\/oidc\/complete\?done=[\w-]{43}$/,
    );
    expect(stored.errorURL).toBe(`${TEST_BASE_URL}${COMPLETE_PATH}`);
    expect(JSON.stringify(stored)).not.toContain('evil');
    const url = (response.json() as { url: string }).url;
    expect(await jar.land(app, idp.authorize(url))).toBe(LINKED_URL);
    expect(oidcAccounts(db)).toHaveLength(1);

    // An untrusted one, or a body that is not JSON: rejected without starting the flow.
    db.delete(schema.verification).run();
    const untrusted = await jar.post(app, '/api/auth/oidc/link', {
      payload: { callbackURL: 'https://evil.example/' },
    });
    expect(untrusted.statusCode).toBe(403);
    expect(untrusted.json()).toMatchObject({ code: 'INVALID_CALLBACK_URL' });
    expect(untrusted.headers['set-cookie']).toBeUndefined();
    const text = await jar.post(app, '/api/auth/oidc/link', {
      headers: { 'content-type': 'text/plain' },
      payload: 'callbackURL=x',
    });
    expect(text.statusCode).toBe(415);
    expect(text.headers['set-cookie']).toBeUndefined();
    expect(verificationRows(db)).toEqual([]);
  });

  it.each([
    ['a local account without a verified email', {}, false],
    ['DISABLE_SIGNUP', { DISABLE_SIGNUP: 'true' }, false],
    ['an identity already linked to it', {}, true],
  ])('links explicitly from a session: %s', async (_name, env, linkedBefore) => {
    const { app, db, idp, jar } = await createLinkApp(env);
    if (linkedBefore) expect(await jar.link(app, idp)).toBe(LINKED_URL);
    const before = authRows(db);
    const user = userByEmail(db, EMAIL);
    expect(user?.emailVerified).toBe(false);

    expect(await jar.link(app, idp)).toBe(LINKED_URL);

    const after = authRows(db);
    expect(after.users).toEqual(before.users);
    expect(oidcAccounts(db)).toMatchObject([
      { accountId: `${idp.issuer}|subject-ada`, userId: user?.id, password: null },
    ]);
    // The password and the session of the browser stay as they were.
    expect(after.accounts.find(({ providerId }) => providerId === 'credential')).toEqual(
      before.accounts.find(({ providerId }) => providerId === 'credential'),
    );
    expect(after.sessions).toEqual(before.sessions);
    expect((await me(app, jar)).json()).toMatchObject({ email: EMAIL });
    expect(jar.name('oidc_flow')).toBeUndefined();
    expect(jar.name('state')).toBeUndefined();

    // Then it signs in to the same account both ways.
    const oidc = new CookieJar();
    expect(await oidc.login(app, idp)).toBe(SUCCESS_URL);
    expect((await me(app, oidc)).json()).toMatchObject({ id: user?.id, email: EMAIL });
    expect(await passwordStatus(app)).toBe(200);
    // The login by OIDC verifies the local email (#91), and creates nobody.
    expect(authRows(db).users).toMatchObject([{ id: user?.id, emailVerified: true }]);
    expect(oidcAccounts(db)).toHaveLength(1);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['another email', { email: 'other@example.com' }, 'email_mismatch'],
    ['email_verified false', { email_verified: false }, 'email_not_verified'],
    ['email_verified "true"', { email_verified: 'true' }, 'email_not_verified'],
    ['no email_verified', { email_verified: undefined }, 'email_not_verified'],
    ['no email', { email: undefined }, 'email_not_verified'],
  ])('rejects an explicit link: %s', async (_name, claims, code) => {
    const { app, db, idp, jar } = await createLinkApp();
    Object.assign(idp.claims, claims);
    idp.userinfo = { sub: IDENTITY.sub };
    const before = authRows(db);
    expect(await jar.link(app, idp)).toBe(linkErrorUrl(code));
    expect(authRows(db)).toEqual(before);
    expect((await me(app, jar)).statusCode).toBe(200);
  });

  it('rejects an explicit link: an identity of another user', async () => {
    const { app, db, idp, jar } = await createLinkApp();
    // Somebody else signed up with this identity, under another email.
    idp.claims = { ...IDENTITY, email: 'other@example.com' };
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    const before = authRows(db);
    idp.claims = { ...IDENTITY };
    expect(await jar.link(app, idp)).toBe(linkErrorUrl('already_linked'));
    expect(authRows(db)).toEqual(before);
    expect(oidcAccounts(db)).toMatchObject([{ userId: userByEmail(db, 'other@example.com')?.id }]);
  });

  it('guards the link endpoint', async () => {
    const { app, db, jar } = await createLinkApp();
    const { headers } = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: TEST_BASE_URL },
      payload: { email: EMAIL, password: PASSWORD },
    });
    const authorization = `Bearer ${headers['set-auth-token']}`;
    db.delete(schema.verification).run();
    const link = (requestHeaders: Record<string, string | undefined>) =>
      app.inject({
        method: 'POST',
        url: '/api/auth/oidc/link',
        headers: Object.fromEntries(
          Object.entries(requestHeaders).filter((entry): entry is [string, string] => entry[1] !== undefined),
        ),
      });
    const cookie = jar.header();

    const cases: [Record<string, string | undefined>, number, string | undefined][] = [
      [{ origin: TEST_BASE_URL }, 401, undefined],
      [{}, 401, undefined],
      [{ origin: TEST_BASE_URL, authorization }, 400, 'COOKIE_SESSION_REQUIRED'],
      [{ origin: TEST_BASE_URL, authorization, cookie }, 400, 'COOKIE_SESSION_REQUIRED'],
      [{ origin: 'https://evil.example', cookie }, 403, 'INVALID_ORIGIN'],
      [{ origin: 'null', cookie }, 403, 'MISSING_OR_NULL_ORIGIN'],
      [{ cookie }, 403, 'MISSING_OR_NULL_ORIGIN'],
    ];
    for (const [requestHeaders, status, code] of cases) {
      const response = await link(requestHeaders);
      const name = JSON.stringify(Object.keys(requestHeaders));
      expect(response.statusCode, name).toBe(status);
      if (code) expect(response.json(), name).toMatchObject({ code });
      expect(response.headers['set-cookie'], name).toBeUndefined();
    }
    expect(verificationRows(db)).toEqual([]);
  });

  it('answers 503 to a link while the provider is not available', async () => {
    const { app, db, jar } = await createLinkApp({}, (idp) => idp.failing.set('discovery', 503));
    const response = await jar.post(app, '/api/auth/oidc/link');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(verificationRows(db)).toEqual([]);
  });

  it('does not link a user disabled during the flow', async () => {
    const { app, db, idp, jar } = await createLinkApp();
    const callback = idp.authorize(await jar.startLink(app));
    db.update(schema.user).set({ disabledAt: new Date() }).run();
    const before = authRows(db);
    expect(await jar.land(app, callback)).toBe(linkErrorUrl('account_disabled'));
    expect(authRows(db)).toEqual(before);
    expect(oidcAccounts(db)).toEqual([]);
  });

  it('stores no provider tokens when linking', async () => {
    const { app, db, idp, jar } = await createLinkApp();
    expect(await jar.link(app, idp)).toBe(LINKED_URL);
    // And in the flow of the app, from the browser to the exchange.
    const { verifier, challenge } = pkce();
    const page = await new CookieJar().loginApp(app, idp, challenge);
    expect((await exchange(app, { code: codeOf(page), codeVerifier: verifier })).statusCode).toBe(200);

    const stored = everyValue(db);
    expect(stored).toContain(`${idp.issuer}|subject-ada`);
    const tokens = idp.issued.filter((value) => !value.startsWith('code-'));
    expect(tokens.length).toBeGreaterThanOrEqual(6);
    for (const token of tokens) expect(stored).not.toContain(token);
    expect(oidcAccounts(db)).toMatchObject([{ accessToken: null, refreshToken: null, idToken: null }]);
  });

  it.each<[string, Record<string, string> | 'token']>([
    ['access_denied', { error: 'access_denied', error_description: 'evil text' }],
    ['provider_error', { error: 'whatever', error_description: 'evil text' }],
    ['provider_error', 'token'],
  ])('returns link errors to settings: %s %j', async (code, failure) => {
    const { app, db, idp, jar } = await createLinkApp();
    const before = authRows(db);
    const location = await jar.startLink(app);
    let page: string;
    if (failure === 'token') {
      idp.failing.set('token', 400);
      page = await jar.land(app, idp.authorize(location));
    } else {
      const state = new URL(location).searchParams.get('state') ?? '';
      page = await jar.land(app, `/api/auth/callback/oidc?${new URLSearchParams({ state, ...failure })}`);
    }
    expect(page).toBe(linkErrorUrl(code));
    expect(page).not.toContain('evil');
    expect(authRows(db)).toEqual(before);
  });

  it('expires a link flow without its cookie or session', async () => {
    const { app, db, idp, jar } = await createLinkApp();
    const complete = (browser: CookieJar, query: string) => browser.land(app, `${COMPLETE_PATH}${query}`);

    // The callback in a browser without the cookies of the flow.
    const elsewhere = idp.authorize(await jar.startLink(app));
    expect(await new CookieJar().land(app, elsewhere)).toBe(errorUrl('flow_expired'));
    jar.cookies.delete(jar.name('oidc_flow') ?? '');

    // Its `done` without the cookie of the flow.
    const done = await linkedCallback(app, idp, jar);
    const withoutCookie = new CookieJar();
    withoutCookie.cookies.set(
      jar.name('session_token') ?? '',
      jar.cookies.get(jar.name('session_token') ?? '') ?? '',
    );
    expect(await complete(withoutCookie, done.search)).toBe(errorUrl('flow_expired'));
    jar.cookies.delete(jar.name('oidc_flow') ?? '');

    // With the cookie: `done` missing, repeated, of another flow or made up.
    const other = await linkedCallback(app, idp, jar);
    jar.cookies.delete(jar.name('oidc_flow') ?? '');
    const right = (await linkedCallback(app, idp, jar)).searchParams.get('done') ?? '';
    const cookies = new Map(jar.cookies);
    for (const query of [
      '',
      `?done=${right}&done=${right}`,
      other.search,
      `?done=${'A'.repeat(43)}`,
      '?done=',
    ]) {
      for (const [name, value] of cookies) jar.cookies.set(name, value);
      expect(await complete(jar, query), query).toBe(linkErrorUrl('flow_expired'));
    }

    // With its `done` but without a session.
    for (const [name, value] of cookies) jar.cookies.set(name, value);
    jar.cookies.delete(jar.name('session_token') ?? '');
    expect(await complete(jar, `?done=${right}`)).toBe(linkErrorUrl('flow_expired'));

    // And with everything, once.
    for (const [name, value] of cookies) jar.cookies.set(name, value);
    expect(await complete(jar, `?done=${right}`)).toBe(LINKED_URL);
    expect(await complete(jar, `?done=${right}`)).toBe(errorUrl('flow_expired'));
    expect(oidcAccounts(db)).toHaveLength(1);
  });

  it('does not change the flows of the other clients', async () => {
    const { app, idp } = await createOidcApp();
    const jar = new CookieJar();
    const callback = await jar.get(app, idp.authorize(await jar.start(app)));
    // The web flow goes on to `complete` without `done`, and ends as in #91.
    expect(callback.headers.location).toBe(`${TEST_BASE_URL}${COMPLETE_PATH}`);
    expect(await jar.land(app, String(callback.headers.location))).toBe(SUCCESS_URL);
  });

  it.each<[string, (scenario: { app: TestApp; db: TestDb; jar: CookieJar }) => Promise<unknown>]>([
    ['the session is deleted', async ({ db }) => db.delete(schema.session).run()],
    [
      'another user signs in in the browser',
      async ({ app, jar }) => {
        await signUp(app, 'other@example.com');
        jar.cookies.delete(jar.name('session_token') ?? '');
        await jar.signIn(app, 'other@example.com');
      },
    ],
    [
      'the user is deleted',
      async ({ db }) => db.delete(schema.user).where(eq(schema.user.email, EMAIL)).run(),
    ],
  ])('does not link after the session ends or changes: %s', async (_name, change) => {
    const { app, db, idp, jar } = await createLinkApp();
    const callback = idp.authorize(await jar.startLink(app));
    await change({ app, db, jar });
    const before = authRows(db);
    expect(await jar.land(app, callback)).toBe(linkErrorUrl('flow_expired'));
    expect(authRows(db)).toEqual(before);
    expect(oidcAccounts(db)).toEqual([]);
  });
});
