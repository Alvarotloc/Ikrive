import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, onTestFinished, vi } from 'vitest';
import { createAuth } from '../src/auth';
import { loadConfig } from '../src/config';
import { createTestApp, listenRaw, signUp, TEST_BASE_URL } from './helpers';
import { authRows, createFakeIdp, OIDC_ENV, type TestApp } from './oidc-provider';

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct-horse-battery';
const WRONG_PASSWORD = 'wrong-horse-battery';
const NEW_PASSWORD = 'new-horse-battery-staple';

const MODES = [
  ['with OIDC', OIDC_ENV],
  ['without OIDC', {}],
] as const;

const createModeApp = (env: Record<string, string>) => createTestApp(env, { fetch: createFakeIdp().fetch });

const post = (app: TestApp, path: string, payload: object, cookie?: string) =>
  app.inject({
    method: 'POST',
    url: `/api/auth${path}`,
    headers: { origin: TEST_BASE_URL, ...(cookie ? { cookie } : {}) },
    payload,
  });

describe('spellings', () => {
  const PATH = '/api/auth/verify-password';

  const PATHS = [
    // They reached the endpoint before it was closed.
    PATH,
    `${PATH}?a=1`,
    `${PATH}?`,
    `${PATH}#x`,
    '/api/auth/x/../verify-password',
    '/api/auth/./verify-password',
    '/api/auth/x/%2e%2e/verify-password',
    '/api/auth/x/.%2E/verify-password',
    '/api/auth/x\\..\\verify-password',
    '/api/auth/../auth/verify-password',
    `${TEST_BASE_URL}${PATH}`,
    `http://other.example${PATH}`,
    // Better Auth takes them for the closed path.
    `${PATH}/`,
    `${PATH}//`,
    `${PATH}/.`,
    `${PATH}/x/..`,
    // They reach Better Auth, which finds no endpoint.
    '/api/auth//verify-password',
    '/api/auth/\\verify-password',
    '/api/auth/api/auth/verify-password',
    '/api/auth/Verify-Password',
    '/api/auth/VERIFY-PASSWORD',
    '/api/auth/%76erify-password',
    '/api/auth/verify%2Dpassword',
    '/api/auth/%2Fverify-password',
    `${PATH}%2F`,
    `${PATH}%20`,
    `${PATH}%00`,
    `${PATH}%3F`,
    `${PATH};a=1`,
    `${PATH}.`,
    '/%61pi/auth/verify-password',
    '/api/%61uth/verify-password',
    // Fastify does not route them to Better Auth.
    '/API/auth/verify-password',
    '//api/auth/verify-password',
    '/api//auth/verify-password',
    '/api/auth%2Fverify-password',
    '/api/auth\\verify-password',
    '/x/../api/auth/verify-password',
    '/verify-password',
  ];

  const METHODS = ['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'QUERY'];

  // Better Auth builds its URL with them.
  const FORWARDED: Record<string, string>[] = [
    { 'x-forwarded-host': 'a.b/x' },
    { 'x-forwarded-proto': 'javascript' },
  ];

  const REQUESTS: { path: string; method?: string; headers?: Record<string, string> }[] = [
    ...PATHS.map((path) => ({ path })),
    ...METHODS.map((method) => ({ path: PATH, method })),
    ...FORWARDED.map((headers) => ({ path: PATH, headers })),
  ];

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

  it.each(MODES)('closes every spelling of verify-password: %s', async (_mode, env) => {
    const { app, db } = await createModeApp(env);
    // Also when an assertion fails, whose error is reported even if closing fails too.
    onTestFinished(() => app.close());
    const { cookie } = await signUp(app, EMAIL);
    const { send } = await listenRaw(app);
    const headers = { origin: TEST_BASE_URL, 'content-type': 'application/json', cookie };
    // The session is valid: no request below fails for lack of it.
    expect((await send('/api/me', { headers: { cookie } })).status).toBe(200);

    const before = authRows(db);
    expect(before.sessions).toHaveLength(1);

    const results = [];
    for (const { path, method = 'POST', headers: extra } of REQUESTS) {
      scrypt.mockClear();
      const response = await send(path, {
        method,
        headers: { ...headers, ...extra },
        body: JSON.stringify({ password: PASSWORD }),
      });
      const request = [method, path, ...Object.values(extra ?? {})].join(' ');
      results.push({ request, status: response.status, verified: scrypt.mock.calls.length });
    }
    expect(results.filter(({ status, verified }) => status !== 404 || verified > 0)).toEqual([]);
    expect(authRows(db)).toEqual(before);

    // The same helper sends the body and the spy sees a password being verified: above, none was.
    scrypt.mockClear();
    const signedIn = await send('/api/auth/sign-in/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    expect(signedIn.status).toBe(200);
    expect(scrypt).toHaveBeenCalledTimes(1);
  });
});

describe('closed paths', () => {
  const SMTP_ENV = { SMTP_HOST: '127.0.0.1', SMTP_FROM: 'ikrive@example.com' };
  const SOCIAL = [
    '/account-info',
    '/get-access-token',
    '/link-social',
    '/refresh-token',
    '/sign-in/social',
    '/unlink-account',
  ];
  const RESET = ['/request-password-reset', '/reset-password'];
  /** Closed in every mode. */
  const ALWAYS = ['/reset-password/:token', '/verify-password'];

  it.each([
    ['with OIDC', OIDC_ENV, [...SOCIAL, ...RESET, ...ALWAYS]],
    ['without OIDC', {}, [...RESET, ...ALWAYS]],
    ['with OIDC and SMTP', { ...OIDC_ENV, ...SMTP_ENV }, [...SOCIAL, ...ALWAYS]],
    ['with SMTP', SMTP_ENV, ALWAYS],
  ])('closes exactly these paths: %s', async (_mode, env, expected) => {
    const { app, db, dataDir } = await createModeApp(env);
    const config = loadConfig({ NODE_ENV: 'test', BASE_URL: TEST_BASE_URL, DATA_DIR: dataDir });
    // Without OIDC: the endpoints of Better Auth itself.
    const endpoints = Object.entries(createAuth(db, config).api);

    const requested: string[] = [];
    const closed: string[] = [];
    const withoutPath: string[] = [];
    for (const [name, { path, options }] of endpoints) {
      if (!path) {
        withoutPath.push(name);
        continue;
      }
      const url = `/api/auth${path.replace(/:\w+/, 'x')}`;
      const method = [options.method].flat().includes('POST') ? 'POST' : 'GET';
      const response = await app.inject({
        method,
        url,
        headers: { origin: TEST_BASE_URL },
        ...(method === 'POST' ? { payload: {} } : {}),
      });
      requested.push(path);
      // Better Auth's router answers an unknown path with a 404 without a body.
      if (response.statusCode === 404 && response.body === 'Not Found') closed.push(path);
    }

    expect(closed.sort()).toEqual([...expected].sort());
    // The only one that is not served over HTTP.
    expect(withoutPath).toEqual(['setPassword']);
    expect(new Set(requested).size).toBe(endpoints.length - withoutPath.length);
    expect(requested.length).toBeGreaterThan(closed.length);
  });
});

describe('password endpoints in use', () => {
  it.each(MODES)('keeps sign-in and change of password: %s', async (_mode, env) => {
    const { app } = await createModeApp(env);
    const { cookie } = await signUp(app, EMAIL);
    const signIn = (password: string) => post(app, '/sign-in/email', { email: EMAIL, password });
    const changePassword = (currentPassword: string) =>
      post(app, '/change-password', { currentPassword, newPassword: NEW_PASSWORD }, cookie);

    expect((await signIn(PASSWORD)).statusCode).toBe(200);
    const rejected = await signIn(WRONG_PASSWORD);
    expect(rejected.statusCode).toBe(401);
    expect(rejected.json()).toMatchObject({ code: 'INVALID_EMAIL_OR_PASSWORD' });

    const unchanged = await changePassword(WRONG_PASSWORD);
    expect(unchanged.statusCode).toBe(400);
    expect(unchanged.json()).toMatchObject({ code: 'INVALID_PASSWORD' });

    expect((await changePassword(PASSWORD)).statusCode).toBe(200);
    expect((await signIn(NEW_PASSWORD)).statusCode).toBe(200);
    expect((await signIn(PASSWORD)).statusCode).toBe(401);
  });
});
