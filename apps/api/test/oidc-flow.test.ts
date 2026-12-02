import { request as httpRequest } from 'node:http';
import { inspect } from 'node:util';
import { OIDC_ERROR_CODES } from '@ikrive/shared';
import { sql } from 'drizzle-orm';
import { generateKeyPair, type JWTPayload, SignJWT, UnsecuredJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import * as schema from '../src/db/schema';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import {
  authRows,
  CLIENT_ID,
  CLIENT_SECRET,
  CookieJar,
  createFakeIdp,
  createOidcApp,
  errorUrl,
  type FakeIdp,
  OIDC_ENV,
  SUCCESS_URL,
  signRs256,
  type TestApp,
} from './oidc-provider';

const foreign = await generateKeyPair('RS256');

const PASSWORD = 'correct-horse-battery';

const signIn = (app: TestApp, email = 'ada@example.com') =>
  app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: { origin: TEST_BASE_URL },
    payload: { email, password: PASSWORD },
  });

const me = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/me', headers });

const EMPTY = { users: [], accounts: [], sessions: [] };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('login without the provider', () => {
  it('does not change login without OIDC', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const { app } = await createTestApp({}, { fetch });
    const { cookie, response } = await signUp(app);
    expect(response.statusCode).toBe(200);
    expect((await me(app, { cookie })).statusCode).toBe(200);

    const signedIn = await signIn(app);
    expect(signedIn.statusCode).toBe(200);
    const authorization = `Bearer ${signedIn.headers['set-auth-token']}`;
    expect((await me(app, { authorization })).statusCode).toBe(200);
    const accounts = await app.inject({
      method: 'GET',
      url: '/api/auth/list-accounts',
      headers: { authorization },
    });
    expect(accounts.json()).toMatchObject([{ providerId: 'credential' }]);

    for (const [method, path] of [
      ['GET', 'login'],
      ['GET', 'complete'],
      ['POST', 'link'],
      ['POST', 'exchange'],
    ] as const) {
      const missing = await app.inject({
        method,
        url: `/api/auth/oidc/${path}`,
        headers: { origin: TEST_BASE_URL, cookie },
        ...(method === 'POST' ? { payload: { code: 'x', codeVerifier: 'y'.repeat(43) } } : {}),
      });
      expect(missing.statusCode, path).toBe(404);
    }
    // The core social endpoints stay as they were: not closed, just without providers.
    const social = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/social',
      headers: { origin: TEST_BASE_URL },
      payload: { provider: 'oidc' },
    });
    expect(social.json()).toMatchObject({ code: 'PROVIDER_NOT_FOUND' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps password login and sessions working while discovery hangs', async () => {
    const { app, idp } = await createOidcApp({}, { prepare: (idp) => idp.hanging.add('discovery') });
    const { cookie } = await signUp(app);
    expect((await me(app, { cookie })).json()).toMatchObject({ email: 'ada@example.com' });
    const signedIn = await signIn(app);
    expect(signedIn.statusCode).toBe(200);
    const authorization = `Bearer ${signedIn.headers['set-auth-token']}`;
    expect((await me(app, { authorization })).statusCode).toBe(200);
    expect(idp.requests).toHaveLength(1);
  });

  it('keeps password login and sessions working while discovery fails', async () => {
    const { app } = await createOidcApp({}, { prepare: (idp) => idp.failing.set('discovery', 500) });
    const { cookie } = await signUp(app);
    expect((await me(app, { cookie })).statusCode).toBe(200);
  });
});

describe('start of the flow', () => {
  it('sends the authorization request', async () => {
    const { app, db } = await createOidcApp();
    const jar = new CookieJar();
    const response = await jar.get(app, '/api/auth/oidc/login');
    expect(response.statusCode).toBe(302);
    const url = new URL(String(response.headers.location));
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
    const flowCookie = [response.headers['set-cookie']].flat().find((line) => line?.includes('oidc_flow'));
    expect(flowCookie).toMatch(/HttpOnly/);
    expect(flowCookie).toMatch(/SameSite=Lax/);
    expect(flowCookie).toMatch(/Max-Age=600/);
    expect(db.select().from(schema.verification).all()).toHaveLength(1);

    // A second flow shares nothing with the first one.
    const other = new URL(await new CookieJar().start(app));
    for (const name of ['state', 'nonce', 'code_challenge']) {
      expect(other.searchParams.get(name)).not.toBe(url.searchParams.get(name));
    }
  });

  it('accepts client=web', async () => {
    const { app } = await createOidcApp();
    const response = await new CookieJar().get(app, '/api/auth/oidc/login?client=web');
    expect(response.statusCode).toBe(302);
    expect(String(response.headers.location)).toContain('/authorize?');
  });

  it('redirects with provider_unavailable', async () => {
    const { app, db } = await createOidcApp({}, { prepare: (idp) => idp.failing.set('discovery', 503) });
    const jar = new CookieJar();
    const response = await jar.get(app, '/api/auth/oidc/login');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(errorUrl('provider_unavailable'));
    expect(jar.cookies.size).toBe(0);
    expect(db.select().from(schema.verification).all()).toEqual([]);
  });

  it('builds the destinations without a double slash', async () => {
    const { app, idp } = await createOidcApp({ BASE_URL: `${TEST_BASE_URL}/` });
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(await new CookieJar().land(app, '/api/auth/callback/oidc')).toBe(errorUrl('flow_expired'));
  });

  it.each([
    'client=app',
    'client=desktop',
    'client=WEB',
    'client=',
    'client=web&client=web',
    'client=web&client=app',
  ])('rejects an unsupported client: %s', async (query) => {
    const { app, db } = await createOidcApp();
    const response = await app.inject({ method: 'GET', url: `/api/auth/oidc/login?${query}` });
    expect(response.statusCode).toBe(400);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
    expect(db.select().from(schema.verification).all()).toEqual([]);
  });
});

describe('web flow', () => {
  it('completes the flow and creates a session', async () => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);

    const profile = await me(app, { cookie: jar.header() });
    expect(profile.statusCode).toBe(200);
    expect(profile.json()).toMatchObject({ email: 'grace@example.com', name: 'Grace Hopper' });
    const { users, accounts, sessions } = authRows(db);
    expect(users).toMatchObject([{ email: 'grace@example.com', emailVerified: true, image: null }]);
    expect(accounts).toMatchObject([
      { providerId: 'oidc', accountId: `${idp.issuer}|subject-1`, userId: users[0]?.id, password: null },
    ]);
    expect(sessions).toHaveLength(1);
    expect(db.select().from(schema.userSettings).all()).toMatchObject([{ userId: users[0]?.id }]);
    const linked = await app.inject({
      method: 'GET',
      url: '/api/auth/list-accounts',
      headers: { cookie: jar.header() },
    });
    expect(linked.json()).toMatchObject([{ providerId: 'oidc' }]);

    // Nothing of the flow is left: neither its cookies nor the state.
    expect(jar.name('session_token')).toBeDefined();
    expect(jar.name('oidc_flow')).toBeUndefined();
    expect(jar.name('state')).toBeUndefined();
    expect(db.select().from(schema.verification).all()).toEqual([]);
  });

  it.each<[Record<string, unknown>, string]>([
    [{ name: 'Grace Hopper', preferred_username: 'ghopper' }, 'Grace Hopper'],
    [{ name: '', preferred_username: 'ghopper' }, 'ghopper'],
    [{ name: '   ', preferred_username: ' ' }, 'grace'],
    [{ name: undefined, preferred_username: undefined }, 'grace'],
    [{ name: 42, preferred_username: ['x'] }, 'grace'],
  ])('names the user from the available claims: %j', async (claims, expected) => {
    const { app, db, idp } = await createOidcApp();
    Object.assign(idp.claims, claims);
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).users.map(({ name }) => name)).toEqual([expected]);
  });

  it('signs in the same account after its email changes', async () => {
    const { app, db, idp } = await createOidcApp();
    await new CookieJar().login(app, idp);
    const before = authRows(db);
    idp.claims.email = 'new-address@example.com';
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);
    expect((await me(app, { cookie: jar.header() })).json()).toMatchObject({ email: 'grace@example.com' });
    const after = authRows(db);
    expect(after.users).toEqual(before.users);
    expect(after.accounts.map(({ accountId }) => accountId)).toEqual([`${idp.issuer}|subject-1`]);
  });

  it('does not reuse an account of another issuer with the same sub', async () => {
    const { app, db, idp, dataDir } = await createOidcApp();
    await new CookieJar().login(app, idp);

    const other = createFakeIdp('https://other.example.com');
    const config = loadConfig({
      ...OIDC_ENV,
      NODE_ENV: 'test',
      DATA_DIR: dataDir,
      OIDC_ISSUER_URL: other.issuer,
    });
    const otherApp = await buildApp({ config, db, fetch: other.fetch });
    other.claims = { sub: 'subject-1', email: 'mallory@example.com', email_verified: true };
    const jar = new CookieJar();
    expect(await jar.login(otherApp, other)).toBe(SUCCESS_URL);
    expect((await me(otherApp, { cookie: jar.header() })).json()).toMatchObject({
      email: 'mallory@example.com',
    });
    expect(authRows(db).accounts.map(({ accountId }) => accountId)).toEqual([
      `${idp.issuer}|subject-1`,
      'https://other.example.com|subject-1',
    ]);
  });

  it('does not overwrite the user with provider data', async () => {
    const { app, db, idp } = await createOidcApp();
    await signUp(app, 'admin@example.com');
    Object.assign(idp.claims, { role: 'admin', disabledAt: null });
    await new CookieJar().login(app, idp);
    const created = authRows(db).users.find(({ email }) => email === 'grace@example.com');
    expect(created?.role).toBe('user');

    Object.assign(idp.claims, { name: 'Changed', email: 'changed@example.com', picture: 'https://x/y.png' });
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).users.find(({ id }) => id === created?.id)).toEqual(created);
  });
});

describe('verification of the identity', () => {
  const change =
    (changes: Record<string, unknown>) =>
    (claims: JWTPayload): JWTPayload => ({ ...claims, ...changes });
  const seconds = (offset: number) => Math.floor(Date.now() / 1000) + offset;

  it.each<[string, (idp: FakeIdp) => void]>([
    ['no id_token', (idp) => Object.assign(idp, { omitIdToken: true })],
    [
      'signed with another key',
      (idp) => {
        idp.sign = (claims) =>
          new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'rsa' }).sign(foreign.privateKey);
      },
    ],
    [
      'unsigned',
      (idp) => {
        idp.sign = (claims) => new UnsecuredJWT(claims).encode();
      },
    ],
    [
      'HS256 with the client secret',
      (idp) => {
        idp.sign = (claims) =>
          new SignJWT(claims)
            .setProtectedHeader({ alg: 'HS256' })
            .sign(new TextEncoder().encode(CLIENT_SECRET));
      },
    ],
    ['not a JWT', (idp) => Object.assign(idp, { sign: () => 'nope' })],
    ['another iss', (idp) => Object.assign(idp, { mapIdToken: change({ iss: 'https://evil.example' }) })],
    ['no iss', (idp) => Object.assign(idp, { mapIdToken: change({ iss: undefined }) })],
    ['another aud', (idp) => Object.assign(idp, { mapIdToken: change({ aud: 'other' }) })],
    ['no aud', (idp) => Object.assign(idp, { mapIdToken: change({ aud: undefined }) })],
    [
      'several aud without azp',
      (idp) => Object.assign(idp, { mapIdToken: change({ aud: [CLIENT_ID, 'x'] }) }),
    ],
    [
      'several aud with another azp',
      (idp) => Object.assign(idp, { mapIdToken: change({ aud: [CLIENT_ID, 'x'], azp: 'x' }) }),
    ],
    ['expired', (idp) => Object.assign(idp, { mapIdToken: change({ exp: seconds(-120) }) })],
    ['no exp', (idp) => Object.assign(idp, { mapIdToken: change({ exp: undefined }) })],
    ['no iat', (idp) => Object.assign(idp, { mapIdToken: change({ iat: undefined }) })],
    ['not valid yet', (idp) => Object.assign(idp, { mapIdToken: change({ nbf: seconds(600) }) })],
    ['no sub', (idp) => Object.assign(idp, { mapIdToken: change({ sub: undefined }) })],
    ['blank sub', (idp) => Object.assign(idp, { mapIdToken: change({ sub: ' ' }) })],
    ['sub that is not text', (idp) => Object.assign(idp, { mapIdToken: change({ sub: 1 }) })],
    ['no nonce', (idp) => Object.assign(idp, { mapIdToken: change({ nonce: undefined }) })],
    ['another nonce', (idp) => Object.assign(idp, { mapIdToken: change({ nonce: 'other' }) })],
  ])('rejects an invalid identity: %s', async (_name, spoil) => {
    const { app, db, idp } = await createOidcApp(
      {},
      {
        // The provider claims to support them: they must be rejected all the same.
        prepare: (idp) =>
          Object.assign(idp.metadata, {
            id_token_signing_alg_values_supported: ['RS256', 'HS256', 'none'],
          }),
      },
    );
    Object.assign(idp.userinfo, idp.claims);
    spoil(idp);
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(errorUrl('provider_error'));
    expect(authRows(db)).toEqual(EMPTY);
    expect(jar.name('session_token')).toBeUndefined();
  });

  it('accepts several audiences with its own azp and a small clock skew', async () => {
    const { app, idp } = await createOidcApp();
    idp.mapIdToken = change({ aud: ['x', CLIENT_ID], azp: CLIENT_ID, exp: seconds(-30) });
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
  });

  it('rejects a callback of another issuer', async () => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    const callback = new URL(idp.authorize(await jar.start(app)));
    callback.searchParams.set('iss', 'https://evil.example');
    expect(await jar.land(app, callback.href)).toBe(errorUrl('provider_error'));
    expect(authRows(db)).toEqual(EMPTY);
  });

  it('reads the profile from userinfo', async () => {
    const { app, db, idp } = await createOidcApp();
    idp.claims = { sub: 'subject-1' };
    idp.userinfo = {
      sub: 'subject-1',
      email: 'Info@Example.com',
      email_verified: true,
      name: 'From userinfo',
    };
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).users).toMatchObject([
      { email: 'info@example.com', emailVerified: true, name: 'From userinfo' },
    ]);
    const request = idp.requests.find(({ endpoint }) => endpoint === 'userinfo');
    expect(request?.headers.get('authorization')).toMatch(/^Bearer access-/);
  });

  it('does not ask userinfo when the id_token has the email', async () => {
    const { app, idp } = await createOidcApp();
    await new CookieJar().login(app, idp);
    expect(idp.requests.map(({ endpoint }) => endpoint)).not.toContain('userinfo');
  });

  it.each([['another'], [undefined], [1]])('rejects a userinfo with another sub: %s', async (sub) => {
    const { app, db, idp } = await createOidcApp();
    idp.claims = { sub: 'subject-1' };
    idp.userinfo = { sub, email: 'victim@example.com', email_verified: true };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('provider_error'));
    expect(authRows(db)).toEqual(EMPTY);
  });

  it('does not mix the email and email_verified sources', async () => {
    const userinfoEmail = await createOidcApp();
    userinfoEmail.idp.claims = { sub: 'subject-1', email_verified: true };
    userinfoEmail.idp.userinfo = { sub: 'subject-1', email: 'info@example.com' };
    expect(await new CookieJar().login(userinfoEmail.app, userinfoEmail.idp)).toBe(SUCCESS_URL);
    expect(authRows(userinfoEmail.db).users).toMatchObject([{ emailVerified: false }]);

    const idTokenEmail = await createOidcApp();
    idTokenEmail.idp.claims = { sub: 'subject-1', email: 'token@example.com' };
    idTokenEmail.idp.userinfo = { sub: 'subject-1', email: 'token@example.com', email_verified: true };
    expect(await new CookieJar().login(idTokenEmail.app, idTokenEmail.idp)).toBe(SUCCESS_URL);
    expect(authRows(idTokenEmail.db).users).toMatchObject([{ emailVerified: false }]);
  });

  it.each([
    undefined,
    null,
    '',
    'nobody',
    'a@b',
    'a b@example.com',
    'a@example.com\nb@example.com',
    7,
    ['a@example.com'],
  ])('rejects a missing or invalid email: %j', async (email) => {
    const { app, db, idp } = await createOidcApp();
    idp.claims = { sub: 'subject-1', email, email_verified: true };
    idp.userinfo = { sub: 'subject-1', email, email_verified: true };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('email_missing'));
    expect(authRows(db)).toEqual(EMPTY);
  });

  it('rejects a missing email when the provider has no userinfo', async () => {
    const { app, db, idp } = await createOidcApp(
      {},
      { prepare: (idp) => Object.assign(idp.metadata, { userinfo_endpoint: undefined }) },
    );
    idp.claims = { sub: 'subject-1' };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('email_missing'));
    expect(authRows(db)).toEqual(EMPTY);
  });

  it('closes the core social endpoints', async () => {
    const { app, db, idp } = await createOidcApp();
    const { cookie } = await signUp(app);
    const before = authRows(db);
    const origin = await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = new URL(origin);
    /** Over a real socket: `inject` would normalize the path. */
    const send = (method: string, path: string, headers: Record<string, string>, body: string) =>
      new Promise<number>((resolve, reject) => {
        const request = httpRequest(
          {
            host: '127.0.0.1',
            port,
            method,
            path,
            headers: {
              ...headers,
              origin: TEST_BASE_URL,
              ...(body
                ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
                : {}),
            },
          },
          (response) => {
            response.resume();
            response.on('end', () => resolve(response.statusCode ?? 0));
          },
        );
        request.on('error', reject);
        request.end(body);
      });

    const idToken = { token: await signRs256(idp.idTokenClaims('nonce')), nonce: 'nonce' };
    const endpoints: [string, string, object | null][] = [
      ['POST', 'sign-in/social', { provider: 'oidc' }],
      ['POST', 'sign-in/social', { provider: 'oidc', idToken }],
      ['POST', 'link-social', { provider: 'oidc', callbackURL: '/' }],
      ['POST', 'link-social', { provider: 'oidc', idToken }],
      ['POST', 'unlink-account', { providerId: 'credential' }],
      ['POST', 'get-access-token', { providerId: 'oidc' }],
      ['POST', 'refresh-token', { providerId: 'oidc' }],
      ['GET', 'account-info', null],
    ];
    const signedIn: Record<string, string>[] = [{}, { cookie }];
    for (const [method, path, body] of endpoints) {
      const variants = [
        path,
        `${path}/`,
        `${path}//`,
        `/${path}`,
        path.replace('/', '//'),
        path.toUpperCase(),
        `%${path.charCodeAt(0).toString(16)}${path.slice(1)}`,
        `x/../${path}`,
        `x/%2e%2e/${path}`,
        `./${path}`,
        `${path}?x=1`,
      ];
      for (const headers of signedIn) {
        for (const variant of variants) {
          const status = await send(
            method,
            `/api/auth/${variant}`,
            headers,
            body ? JSON.stringify(body) : '',
          );
          expect(status, `${method} ${variant}`).toBe(404);
        }
      }
    }
    expect(authRows(db)).toEqual(before);
    await app.close();
  });
});

describe('end of the flow', () => {
  /** A started flow whose callback comes back with an error of the provider. */
  async function providerError(app: TestApp, params: Record<string, string>) {
    const jar = new CookieJar();
    const state = new URL(await jar.start(app)).searchParams.get('state') ?? '';
    return jar.land(app, `/api/auth/callback/oidc?${new URLSearchParams({ state, ...params })}`);
  }

  it.each<[string, Record<string, string>]>([
    ['access_denied', { error: 'access_denied' }],
    ['access_denied', { error: 'access_denied', error_description: 'evil text' }],
    ['provider_error', { error: 'server_error', error_description: 'evil text' }],
    ['provider_error', { error: 'whatever&oidc_error=x#frag' }],
    ['provider_error', { error: 'constructor' }],
    ['provider_error', {}],
  ])('maps every failure to a stable code: %s %j', async (code, params) => {
    const { app, db } = await createOidcApp();
    expect(await providerError(app, params)).toBe(errorUrl(code));
    expect(OIDC_ERROR_CODES).toContain(code);
    expect(authRows(db)).toEqual(EMPTY);
  });

  it.each([
    ['token endpoint', 'token' as const],
    ['JWKS', 'jwks' as const],
    ['userinfo', 'userinfo' as const],
  ])('maps every failure to a stable code: %s down', async (_name, endpoint) => {
    const { app, db, idp } = await createOidcApp();
    idp.claims = { sub: 'subject-1' };
    idp.failing.set(endpoint, 400);
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('provider_error'));
    expect(authRows(db)).toEqual(EMPTY);
  });

  describe('expires the flow', () => {
    it('without state', async () => {
      const { app } = await createOidcApp();
      const jar = new CookieJar();
      await jar.start(app);
      expect(await jar.land(app, '/api/auth/callback/oidc?code=x')).toBe(errorUrl('flow_expired'));
    });

    it('with an unknown state', async () => {
      const { app } = await createOidcApp();
      const jar = new CookieJar();
      await jar.start(app);
      expect(await jar.land(app, '/api/auth/callback/oidc?code=x&state=unknown')).toBe(
        errorUrl('flow_expired'),
      );
    });

    it('with a state already used', async () => {
      const { app, db, idp } = await createOidcApp();
      const jar = new CookieJar();
      const callback = idp.authorize(await jar.start(app));
      const cookies = new Map(jar.cookies);
      expect(await jar.land(app, callback)).toBe(SUCCESS_URL);
      const replay = new CookieJar();
      for (const [name, value] of cookies) replay.cookies.set(name, value);
      expect(await replay.land(app, callback)).toBe(errorUrl('flow_expired'));
      expect(authRows(db).sessions).toHaveLength(1);
      expect(replay.name('session_token')).toBeUndefined();
    });

    it('with an expired state', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { app, db, idp } = await createOidcApp();
      const jar = new CookieJar();
      const inTime = idp.authorize(await jar.start(app));
      vi.setSystemTime(Date.now() + 9 * 60_000);
      idp.mapIdToken = (claims) => ({ ...claims, exp: Math.floor(Date.now() / 1000) + 60 });
      expect(await jar.land(app, inTime)).toBe(SUCCESS_URL);
      const before = authRows(db);

      const late = new CookieJar();
      const callback = idp.authorize(await late.start(app));
      vi.setSystemTime(Date.now() + 11 * 60_000);
      expect(await late.land(app, callback)).toBe(errorUrl('flow_expired'));
      expect(authRows(db)).toEqual(before);
    });

    it('in another browser', async () => {
      const { app, db, idp } = await createOidcApp();
      const callback = idp.authorize(await new CookieJar().start(app));
      const clean = new CookieJar();
      expect(await clean.land(app, callback)).toBe(errorUrl('flow_expired'));
      // Another one with its own flow under way.
      const busy = new CookieJar();
      await busy.start(app);
      expect(await busy.land(app, callback)).toBe(errorUrl('flow_expired'));
      expect(authRows(db)).toEqual(EMPTY);
    });
  });

  it('redirects when the callback fails without a redirect', async () => {
    const { app, db, idp } = await createOidcApp();
    // Disables the account once `validateUserInfo` has already accepted it.
    db.run(
      sql.raw(`CREATE TRIGGER disable_late AFTER INSERT ON account
        BEGIN UPDATE user SET disabled_at = 1 WHERE id = NEW.user_id; END`),
    );
    const jar = new CookieJar();
    const callback = await jar.get(app, idp.authorize(await jar.start(app)));
    expect(callback.statusCode).toBe(302);
    expect(callback.body).not.toContain('disabled');
    expect(await jar.land(app, String(callback.headers.location))).toBe(errorUrl('provider_error'));
    expect(authRows(db).sessions).toEqual([]);
    expect(jar.name('session_token')).toBeUndefined();
  });

  it('does not complete outside its flow', async () => {
    const { app, db, idp } = await createOidcApp();
    const { cookie } = await signUp(app);
    const [sessionName = '', sessionValue = ''] = cookie.split(/=(.*)/s);
    const withSession = () => {
      const jar = new CookieJar();
      jar.cookies.set(sessionName, encodeURIComponent(sessionValue));
      return jar;
    };
    const complete = (jar: CookieJar, query = '') => jar.land(app, `/api/auth/oidc/complete${query}`);
    expect((await me(app, { cookie: withSession().header() })).statusCode).toBe(200);
    // The session is from before any of these flows.
    db.update(schema.session)
      .set({ createdAt: new Date(Date.now() - 1000) })
      .run();

    // Without the cookie of the flow, with or without a session.
    expect(await complete(new CookieJar())).toBe(errorUrl('flow_expired'));
    expect(await complete(withSession())).toBe(errorUrl('flow_expired'));
    expect(await complete(withSession(), '?error=access_denied')).toBe(errorUrl('flow_expired'));

    // With the cookie but without a session of this flow.
    const noSession = new CookieJar();
    await noSession.start(app);
    expect(await complete(noSession)).toBe(errorUrl('flow_expired'));
    const oldSession = withSession();
    await oldSession.start(app);
    expect(await complete(oldSession)).toBe(errorUrl('flow_expired'));

    // With a forged cookie: content changed, unsigned, or the signed value of another cookie.
    const signed = withSession();
    await signed.start(app);
    const flowName = signed.name('oidc_flow') ?? '';
    const original = decodeURIComponent(signed.cookies.get(flowName) ?? '');
    const signature = original.slice(original.lastIndexOf('.'));
    const forged = JSON.stringify({ client: 'web', startedAt: 0 });
    for (const value of [
      `${forged}${signature}`,
      forged,
      original.slice(0, -2),
      decodeURIComponent(signed.cookies.get(signed.name('state') ?? '') ?? ''),
      sessionValue,
    ]) {
      const jar = withSession();
      jar.cookies.set(flowName, encodeURIComponent(value));
      expect(await complete(jar), value).toBe(errorUrl('flow_expired'));
    }

    // An error never reaches the success page, not even after a login that went well.
    for (const query of ['?error=access_denied', '?error=', '?error=x&error=y']) {
      const jar = new CookieJar();
      const callback = await jar.get(app, idp.authorize(await jar.start(app)));
      expect(callback.headers.location).toBe(`${TEST_BASE_URL}/api/auth/oidc/complete`);
      const end = await complete(jar, query);
      expect(end).toBe(errorUrl(query === '?error=access_denied' ? 'access_denied' : 'provider_error'));
      // And the cookie of the flow is used up.
      expect(await complete(jar)).toBe(errorUrl('flow_expired'));
    }
  });
});

describe('logs', () => {
  it('never logs code, state or tokens', async () => {
    const lines: string[] = [];
    const { app, idp } = await createOidcApp(
      {},
      { logStream: { write: (line: string) => lines.push(line) } },
    );
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const secrets: string[] = [CLIENT_SECRET];
    const run = async () => {
      const jar = new CookieJar();
      const location = await jar.start(app);
      const params = new URL(location).searchParams;
      secrets.push(params.get('state') ?? '', params.get('nonce') ?? '');
      await jar.land(app, idp.authorize(location));
    };
    await run();
    idp.failing.set('token', 400);
    await run();
    idp.failing.clear();
    idp.mapIdToken = (claims) => ({ ...claims, aud: 'other' });
    await run();
    idp.mapIdToken = (claims) => ({ ...claims, email: undefined });
    idp.userinfo = { sub: 'other' };
    await run();

    secrets.push(...idp.issued);
    expect(secrets.length).toBeGreaterThan(15);
    const printed = consoleSpies.flatMap((spy) =>
      spy.mock.calls.map((args) => args.map((arg) => inspect(arg, { depth: null })).join(' ')),
    );
    const output = [...lines, ...printed].join('\n');
    for (const secret of secrets) expect(output).not.toContain(secret);
    expect(output).toContain('/api/auth/callback/oidc?***');
    expect(output).toContain('/api/auth/oidc/login');
  });
});
