import type { ApiTokenSecret } from '@ikrive/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { session } from '../src/db/schema';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import { APP_ORIGIN, authRows, CookieJar, createOidcApp, SUCCESS_URL, type TestApp } from './oidc-provider';

type Response = Awaited<ReturnType<TestApp['inject']>>;

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'new-horse-battery-staple';

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

const cookieOf = (response: Response) => response.cookies.map((c) => `${c.name}=${c.value}`).join('; ');

const post = (app: TestApp, path: string, payload: object, headers: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url: `/api/auth${path}`,
    headers: { origin: TEST_BASE_URL, ...headers },
    payload,
  });

const signIn = (app: TestApp, password: string, headers: Record<string, string> = {}) =>
  post(app, '/sign-in/email', { email: EMAIL, password }, headers);

/** The request of the Settings card. */
const changePassword = (
  app: TestApp,
  headers: Record<string, string>,
  { currentPassword = PASSWORD, newPassword = NEW_PASSWORD } = {},
) => post(app, '/change-password', { currentPassword, newPassword, revokeOtherSessions: true }, headers);

const me = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/me', headers });

/** The session token of the `set-auth-token` header, which the native clients keep. */
function tokenOf(response: Response): string {
  const token = response.headers['set-auth-token'];
  if (typeof token !== 'string' || token === '') throw new Error('No set-auth-token header');
  return token;
}

/**
 * Two accounts: Ada with the web (`cookie`) and the app (`token`) signed in, and Bob with the web.
 * Every session is valid when it returns.
 */
async function setup() {
  const { app, db } = await createTestApp();
  const ada = await signUp(app, EMAIL);
  expect(ada.response.statusCode).toBe(200);
  const userId = (ada.response.json() as { user: { id: string } }).user.id;
  const bob = await signUp(app, 'bob@example.com', 'Bob');
  expect(bob.response.statusCode).toBe(200);
  const signedIn = await signIn(app, PASSWORD, { origin: APP_ORIGIN });
  expect(signedIn.statusCode).toBe(200);
  const token = tokenOf(signedIn);
  for (const headers of [{ cookie: ada.cookie }, bearer(token), { cookie: bob.cookie }]) {
    expect((await me(app, headers)).statusCode).toBe(200);
  }
  const sessionsOf = (id: string) => db.select().from(session).where(eq(session.userId, id)).all();
  expect(sessionsOf(userId)).toHaveLength(2);
  return { app, db, cookie: ada.cookie, token, bobCookie: bob.cookie, sessions: () => sessionsOf(userId) };
}

/** Only `NEW_PASSWORD` signs in. */
async function expectOnlyNewPassword(app: TestApp) {
  expect((await signIn(app, PASSWORD)).statusCode).toBe(401);
  expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
}

describe('change of password', () => {
  it('rejects a new password out of the limits and changes nothing', async () => {
    const { app, db, cookie } = await setup();
    const before = authRows(db);

    for (const [length, code] of [
      [7, 'PASSWORD_TOO_SHORT'],
      [129, 'PASSWORD_TOO_LONG'],
    ] as const) {
      const response = await changePassword(app, { cookie }, { newPassword: 'x'.repeat(length) });
      expect(response.statusCode, code).toBe(400);
      expect(response.json()).toMatchObject({ code });
      expect(response.headers['set-cookie'], code).toBeUndefined();
      expect(authRows(db), code).toEqual(before);
    }

    // The limits themselves are valid.
    let current = { cookie, password: PASSWORD };
    for (const length of [8, 128]) {
      const newPassword = 'y'.repeat(length);
      const response = await changePassword(
        app,
        { cookie: current.cookie },
        { currentPassword: current.password, newPassword },
      );
      expect(response.statusCode, String(length)).toBe(200);
      expect((await signIn(app, newPassword)).statusCode, String(length)).toBe(200);
      expect((await signIn(app, current.password)).statusCode, String(length)).toBe(401);
      current = { cookie: cookieOf(response), password: newPassword };
    }
  });

  it('with the cookie: closes the other sessions and keeps this one', async () => {
    const { app, cookie, token, bobCookie, sessions } = await setup();

    const response = await changePassword(app, { cookie });

    expect(response.statusCode).toBe(200);
    expect(sessions()).toHaveLength(1);
    expect((await me(app, { cookie })).statusCode).toBe(401);
    expect((await me(app, bearer(token))).statusCode).toBe(401);
    const renewed = await me(app, { cookie: cookieOf(response) });
    expect(renewed.statusCode).toBe(200);
    expect(renewed.json()).toMatchObject({ email: EMAIL });
    const bob = await me(app, { cookie: bobCookie });
    expect(bob.statusCode).toBe(200);
    expect(bob.json()).toMatchObject({ email: 'bob@example.com' });
    await expectOnlyNewPassword(app);
  });

  it('with the app token: closes the other sessions and returns a new token', async () => {
    const { app, cookie, token, sessions } = await setup();

    const response = await changePassword(app, { origin: APP_ORIGIN, ...bearer(token) });

    expect(response.statusCode).toBe(200);
    const newToken = tokenOf(response);
    expect(newToken).not.toBe(token);
    expect(response.headers['access-control-allow-origin']).toBe(APP_ORIGIN);
    expect(String(response.headers['access-control-expose-headers']).toLowerCase()).toContain(
      'set-auth-token',
    );
    expect(sessions()).toHaveLength(1);
    expect((await me(app, bearer(token))).statusCode).toBe(401);
    expect((await me(app, { cookie })).statusCode).toBe(401);
    const renewed = await me(app, bearer(newToken));
    expect(renewed.statusCode).toBe(200);
    expect(renewed.json()).toMatchObject({ email: EMAIL });
    await expectOnlyNewPassword(app);
  });

  it('rejects an account that only signs in with OIDC', async () => {
    const { app, db, idp } = await createOidcApp();
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);
    const cookie = jar.header();
    expect((await me(app, { cookie })).statusCode).toBe(200);
    const before = authRows(db);
    expect(before.accounts.map((account) => account.providerId)).toEqual(['oidc']);
    expect(before.sessions).toHaveLength(1);

    const response = await changePassword(app, { cookie });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'CREDENTIAL_ACCOUNT_NOT_FOUND' });
    expect(authRows(db)).toEqual(before);
    expect((await me(app, { cookie })).statusCode).toBe(200);
  });

  it('keeps the API tokens', async () => {
    const { app, cookie } = await setup();
    const created = await app.inject({
      method: 'POST',
      url: '/api/me/api-tokens',
      headers: { cookie },
      payload: { name: 'Home Assistant' },
    });
    expect(created.statusCode).toBe(201);
    const { token } = created.json() as ApiTokenSecret;
    expect((await me(app, bearer(token))).statusCode).toBe(200);

    expect((await changePassword(app, { cookie })).statusCode).toBe(200);

    expect((await me(app, { cookie })).statusCode).toBe(401);
    const response = await me(app, bearer(token));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ email: EMAIL });
  });

  it('limits the attempts per IP in production', async () => {
    const { app } = await createTestApp({
      NODE_ENV: 'production',
      AUTH_SECRET: 'x'.repeat(32),
      LOG_LEVEL: 'silent',
    });
    const { response, cookie } = await signUp(app, EMAIL);
    expect(response.statusCode).toBe(200);
    // Its own IPs: the counters of Better Auth are shared by the whole process.
    const attempt = (ip: string) =>
      changePassword(app, { cookie, 'x-forwarded-for': ip }, { currentPassword: 'wrong-horse-battery' });

    for (let i = 0; i < 3; i++) {
      const rejected = await attempt('198.51.100.101');
      expect(rejected.statusCode, `#${i}`).toBe(400);
      expect(rejected.json()).toMatchObject({ code: 'INVALID_PASSWORD' });
    }
    expect((await attempt('198.51.100.101')).statusCode).toBe(429);
    expect((await attempt('198.51.100.102')).statusCode).toBe(400);
  });
});
