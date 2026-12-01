import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import { authRows, createFakeIdp, OIDC_ENV, type TestApp } from './oidc-provider';

type Response = Awaited<ReturnType<TestApp['inject']>>;

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'new-horse-battery-staple';

/** The last three are close to the right one: a partial or case-insensitive comparison would accept them. */
const WRONG_PASSWORDS = [
  ['another one', 'wrong-horse-battery'],
  ['in another case', 'Correct-Horse-Battery'],
  ['only its beginning', 'correct-horse'],
  ['with something after it', `${PASSWORD}-staple`],
] as const;

const post = (app: TestApp, path: string, payload: object, cookie?: string) =>
  app.inject({
    method: 'POST',
    url: `/api/auth${path}`,
    headers: { origin: TEST_BASE_URL, ...(cookie ? { cookie } : {}) },
    payload,
  });

const signIn = (app: TestApp, password: string) => post(app, '/sign-in/email', { email: EMAIL, password });

/** The response starts no session: no cookie at all, nor the token of the native clients. */
const expectNoSession = (response: Response) => {
  expect(response.headers['set-cookie']).toBeUndefined();
  expect(response.headers['set-auth-token']).toBeUndefined();
};

const expectInvalidPassword = (response: Response) => {
  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({ code: 'INVALID_PASSWORD', message: 'Invalid password' });
  expectNoSession(response);
};

/** An app with an account. */
async function setup() {
  const { app, db } = await createTestApp();
  const { response, cookie } = await signUp(app, EMAIL);
  expect(response.statusCode).toBe(200);
  return { app, db, cookie };
}

describe('sign-in with a wrong password', () => {
  it.each(WRONG_PASSWORDS)('is rejected and starts no session: %s', async (_name, wrong) => {
    const { app, db } = await setup();
    // The right password signs in with this same request, so only the password can fail below.
    const signedIn = await signIn(app, PASSWORD);
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.headers['set-auth-token']).toEqual(expect.any(String));
    const before = authRows(db);
    expect(before.sessions).toHaveLength(2);

    const response = await signIn(app, wrong);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Invalid email or password',
    });
    expectNoSession(response);
    expect(authRows(db)).toEqual(before);
  });

  it('does not prevent signing in afterwards with the right one', async () => {
    const { app, db } = await setup();
    expect((await signIn(app, 'wrong-horse-battery')).statusCode).toBe(401);
    expect(authRows(db).sessions).toHaveLength(1);

    const response = await signIn(app, PASSWORD);

    expect(response.statusCode).toBe(200);
    expect(authRows(db).sessions).toHaveLength(2);
    const token = response.headers['set-auth-token'];
    const cookie = response.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    for (const headers of [{ cookie }, { authorization: `Bearer ${token}` }]) {
      const me = await app.inject({ method: 'GET', url: '/api/me', headers });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ email: EMAIL });
    }
  });
});

describe('change of password with a wrong current one', () => {
  // `revokeOtherSessions` also replaces every session of the account.
  const changePassword = (app: TestApp, cookie: string, currentPassword: string) =>
    post(
      app,
      '/change-password',
      { currentPassword, newPassword: NEW_PASSWORD, revokeOtherSessions: true },
      cookie,
    );

  it.each(WRONG_PASSWORDS)('changes neither the password nor the sessions: %s', async (_name, wrong) => {
    const { app, db, cookie } = await setup();
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
    const before = authRows(db);
    expect(before.sessions).toHaveLength(2);

    const response = await changePassword(app, cookie, wrong);

    expectInvalidPassword(response);
    expect(authRows(db)).toEqual(before);
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(401);
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
    // The same request with the right password changes it: above, only the password failed.
    expect((await changePassword(app, cookie, PASSWORD)).statusCode).toBe(200);
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await signIn(app, PASSWORD)).statusCode).toBe(401);
  });
});

// Better Auth declares it for the server only (`scope: 'server'`), but its router serves it over HTTP.
describe('closed password verification', () => {
  const MODES = [
    ['with OIDC', OIDC_ENV],
    ['without OIDC', {}],
  ] as const;

  const original = crypto.scrypt;
  let scrypt: MockInstance<typeof crypto.scrypt>;

  // `syncBuiltinESMExports` updates the named export, which is what Better Auth imports.
  beforeEach(() => {
    scrypt = vi.spyOn(crypto, 'scrypt');
    syncBuiltinESMExports();
  });
  afterEach(() => {
    scrypt.mockRestore();
    syncBuiltinESMExports();
    expect(crypto.scrypt).toBe(original);
  });

  it.each(
    MODES.flatMap(([mode, env]) => ['cookie', 'Bearer', 'no session'].map((auth) => ({ mode, env, auth }))),
  )('answers 404 without verifying: $mode, $auth', async ({ env, auth }) => {
    const { app, db } = await createTestApp(env, { fetch: createFakeIdp().fetch });
    const { response: signedUp, cookie } = await signUp(app, EMAIL);
    const session: Record<string, string> =
      auth === 'cookie'
        ? { cookie }
        : auth === 'Bearer'
          ? { authorization: `Bearer ${signedUp.headers['set-auth-token']}` }
          : {};
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: session });
    expect(me.statusCode).toBe(auth === 'no session' ? 401 : 200);
    const before = authRows(db);
    expect(before.sessions).toHaveLength(1);
    scrypt.mockClear();

    for (const [name, password] of [['the right one', PASSWORD], ...WRONG_PASSWORDS] as const) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/verify-password',
        headers: { origin: TEST_BASE_URL, ...session },
        payload: { password },
      });

      expect(response.statusCode, name).toBe(404);
      expect(response.headers['content-type'], name).toMatch(/^text\/plain\b/);
      expect(response.body, name).toBe('Not Found');
      expectNoSession(response);
      expect(scrypt, name).not.toHaveBeenCalled();
      expect(authRows(db), name).toEqual(before);
    }

    // The spy does see a password being verified: above, none was.
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
    expect(scrypt).toHaveBeenCalledTimes(1);
  });
});
