import crypto from 'node:crypto';
import type { ApiToken, ApiTokenSecret } from '@ikrive/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client';
import { apiTokens, user } from '../src/db/schema';
import { createTestApp, signUp } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];
type Response = Awaited<ReturnType<TestApp['inject']>>;

const PASSWORD = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const TOKEN_PATTERN = /^ikv_[0-9a-f]{80}$/;
const DAY_MS = 86_400_000;

const expectProblem = (response: Response, status: number) => {
  expect(response.statusCode).toBe(status);
  expect(response.headers['content-type']).toContain('application/problem+json');
  expect(response.json()).toMatchObject({ status });
};

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Signs up an account (the first one is the admin) and returns its id and session cookie. */
async function createAccount(app: TestApp, email: string, name: string) {
  const { response, cookie } = await signUp(app, email, name);
  expect(response.statusCode).toBe(200);
  return { id: (response.json() as { user: { id: string } }).user.id, email, cookie };
}

async function setup() {
  const { app, db } = await createTestApp();
  const admin = await createAccount(app, 'admin@example.com', 'Admin');
  const ada = await createAccount(app, 'ada@example.com', 'Ada');
  const bob = await createAccount(app, 'bob@example.com', 'Bob');
  return { app, db, admin, ada, bob };
}

const createToken = (app: TestApp, headers: Record<string, string>, payload: object) =>
  app.inject({ method: 'POST', url: '/api/me/api-tokens', headers, payload });

/** Creates a token with the session `cookie` and returns its 201 body. */
async function newToken(app: TestApp, cookie: string, payload: object = { name: 'Home Assistant' }) {
  const response = await createToken(app, { cookie }, payload);
  expect(response.statusCode).toBe(201);
  return response.json() as ApiTokenSecret;
}

const listTokens = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/me/api-tokens', headers });

const deleteToken = (app: TestApp, id: string, headers: Record<string, string>) =>
  app.inject({ method: 'DELETE', url: `/api/me/api-tokens/${id}`, headers });

async function createVehicle(app: TestApp, cookie: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/vehicles',
    headers: { cookie },
    payload: { make: 'Seat', model: 'León' },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as { id: string };
}

const listVehicles = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/vehicles', headers });

const tokenRows = (db: Db) => db.select().from(apiTokens).all();

const signIn = (app: TestApp, email: string, password = PASSWORD) =>
  app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: { origin: ORIGIN },
    payload: { email, password },
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('managing API tokens', () => {
  it('creates a token', async () => {
    const { app, ada } = await setup();

    const before = Date.now();
    const forever = await newToken(app, ada.cookie, { name: '  Home Assistant  ' });
    expect(forever).toMatchObject({ name: 'Home Assistant', lastUsedAt: null, expiresAt: null });
    expect(forever.token).toMatch(TOKEN_PATTERN);
    expect(forever.id).toEqual(expect.any(String));
    expect(Date.parse(forever.createdAt)).toBeGreaterThanOrEqual(before);

    const expiring = await newToken(app, ada.cookie, { name: 'Script', expiresInDays: 30 });
    const expiresAt = Date.parse(expiring.expiresAt ?? '');
    expect(expiresAt - Date.parse(expiring.createdAt)).toBe(30 * DAY_MS);
    expect(Math.abs(expiresAt - (Date.now() + 30 * DAY_MS))).toBeLessThan(5_000);
    expect(expiring.token).not.toBe(forever.token);
  });

  it('stores only the selector and the verifier hash', async () => {
    const { app, db, ada } = await setup();
    const { token } = await newToken(app, ada.cookie);
    const secret = token.slice('ikv_'.length);
    const selector = secret.slice(0, 16);
    const verifier = secret.slice(16);

    const [row] = tokenRows(db);
    expect(row).toMatchObject({
      userId: ada.id,
      name: 'Home Assistant',
      selector,
      verifierHash: crypto.createHash('sha256').update(verifier).digest('hex'),
    });
    for (const value of Object.values(row ?? {})) {
      expect(String(value)).not.toContain(verifier);
      expect(String(value)).not.toContain(secret);
    }
  });

  it('rejects invalid tokens', async () => {
    const { app, db, ada } = await setup();

    for (const payload of [
      { name: '' },
      { name: '   ' },
      { name: 'x', expiresInDays: 0 },
      { name: 'x', expiresInDays: 366 },
      {},
    ]) {
      expectProblem(await createToken(app, { cookie: ada.cookie }, payload), 400);
    }
    expect(tokenRows(db)).toEqual([]);
  });

  it('lists only own tokens without the value', async () => {
    const { app, ada, bob } = await setup();
    const first = await newToken(app, ada.cookie, { name: 'First' });
    const second = await newToken(app, ada.cookie, { name: 'Second', expiresInDays: 7 });
    const foreign = await newToken(app, bob.cookie, { name: 'Bob' });

    const response = await listTokens(app, { cookie: ada.cookie });
    expect(response.statusCode).toBe(200);
    const { token: _second, ...secondListed } = second;
    const { token: _first, ...firstListed } = first;
    expect(response.json()).toEqual([secondListed, firstListed] satisfies ApiToken[]);
    for (const { token } of [first, second, foreign]) {
      expect(response.body).not.toContain(token.slice('ikv_'.length));
    }
    expect(response.body).not.toContain(foreign.id);
  });

  it('requires authentication', async () => {
    const { app, db, ada } = await setup();
    const { id } = await newToken(app, ada.cookie);

    expectProblem(await createToken(app, {}, { name: 'x' }), 401);
    expectProblem(await createToken(app, {}, { name: '' }), 401);
    expectProblem(await listTokens(app, {}), 401);
    expectProblem(await deleteToken(app, id, {}), 401);
    expect(tokenRows(db)).toHaveLength(1);
  });
});

describe('revoking API tokens', () => {
  it('revokes a token', async () => {
    const { app, ada } = await setup();
    const { id, token } = await newToken(app, ada.cookie);
    const kept = await newToken(app, ada.cookie, { name: 'Kept' });
    expect((await listVehicles(app, bearer(token))).statusCode).toBe(200);

    const response = await deleteToken(app, id, { cookie: ada.cookie });
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');

    const listed = (await listTokens(app, { cookie: ada.cookie })).json() as ApiToken[];
    expect(listed.map((t) => t.id)).toEqual([kept.id]);
    expectProblem(await listVehicles(app, bearer(token)), 401);
  });

  it('returns 404 for unknown or foreign tokens', async () => {
    const { app, db, ada, bob } = await setup();
    const foreign = await newToken(app, bob.cookie);

    expectProblem(await deleteToken(app, 'missing', { cookie: ada.cookie }), 404);
    expectProblem(await deleteToken(app, foreign.id, { cookie: ada.cookie }), 404);
    expect(tokenRows(db)).toHaveLength(1);
    expect((await listVehicles(app, bearer(foreign.token))).statusCode).toBe(200);
  });

  it('deletes the tokens with the user', async () => {
    const { app, db, admin, ada } = await setup();
    await newToken(app, ada.cookie);
    await newToken(app, admin.cookie);

    const response = await app.inject({
      method: 'DELETE',
      url: `/api/admin/users/${ada.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(response.statusCode).toBe(204);
    expect(tokenRows(db).map((row) => row.userId)).toEqual([admin.id]);
  });
});

describe('requests with an API token', () => {
  it('acts as its user', async () => {
    const { app, ada, bob } = await setup();
    const vehicle = await createVehicle(app, ada.cookie);
    await createVehicle(app, bob.cookie);
    const { token } = await newToken(app, ada.cookie);

    const added = await app.inject({
      method: 'POST',
      url: `/api/vehicles/${vehicle.id}/odometer`,
      headers: bearer(token),
      payload: { date: '2024-06-10', value: 15_000 },
    });
    expect(added.statusCode).toBe(201);

    const readings = await app.inject({
      method: 'GET',
      url: `/api/vehicles/${vehicle.id}/odometer`,
      headers: { cookie: ada.cookie },
    });
    expect(readings.json()).toMatchObject([{ value: 15_000, date: '2024-06-10' }]);

    const vehicles = await listVehicles(app, bearer(token));
    expect(vehicles.statusCode).toBe(200);
    expect((vehicles.json() as { id: string }[]).map((v) => v.id)).toEqual([vehicle.id]);

    // The scheme is case insensitive.
    expect((await listVehicles(app, { authorization: `bearer ${token}` })).statusCode).toBe(200);
  });

  it("hides other users' data", async () => {
    const { app, ada, bob } = await setup();
    const foreign = await createVehicle(app, bob.cookie);
    const { token } = await newToken(app, ada.cookie);

    expectProblem(
      await app.inject({ method: 'GET', url: `/api/vehicles/${foreign.id}`, headers: bearer(token) }),
      404,
    );
    expectProblem(
      await app.inject({
        method: 'POST',
        url: `/api/vehicles/${foreign.id}/odometer`,
        headers: bearer(token),
        payload: { date: '2024-06-10', value: 15_000 },
      }),
      404,
    );
    const readings = await app.inject({
      method: 'GET',
      url: `/api/vehicles/${foreign.id}/odometer`,
      headers: { cookie: bob.cookie },
    });
    expect(readings.json()).toEqual([]);
  });

  it('records the last use', async () => {
    const { app, db, ada } = await setup();
    const { id, token } = await newToken(app, ada.cookie);

    const before = Date.now();
    expect((await listVehicles(app, bearer(token))).statusCode).toBe(200);
    const after = Date.now();

    const [listed] = (await listTokens(app, { cookie: ada.cookie })).json() as ApiToken[];
    const lastUsedAt = Date.parse(listed?.lastUsedAt ?? '');
    expect(lastUsedAt).toBeGreaterThanOrEqual(before);
    expect(lastUsedAt).toBeLessThanOrEqual(after);
    const row = db.select().from(apiTokens).where(eq(apiTokens.id, id)).get();
    expect(row?.lastUsedAt?.getTime()).toBe(lastUsedAt);
  });

  it('keeps native session bearer tokens working', async () => {
    const { app, ada } = await setup();
    const vehicle = await createVehicle(app, ada.cookie);
    const signedIn = await signIn(app, ada.email);
    expect(signedIn.statusCode).toBe(200);
    const sessionToken = signedIn.headers['set-auth-token'];
    expect(sessionToken).toEqual(expect.any(String));

    const response = await listVehicles(app, bearer(String(sessionToken)));
    expect(response.statusCode).toBe(200);
    expect((response.json() as { id: string }[]).map((v) => v.id)).toEqual([vehicle.id]);
    // A session bearer still manages tokens.
    expect((await listTokens(app, bearer(String(sessionToken)))).statusCode).toBe(200);
  });
});

describe('rejected API tokens', () => {
  it('rejects invalid tokens with the same 401', async () => {
    const { app, db, admin, ada } = await setup();
    const { token } = await newToken(app, ada.cookie);
    const revoked = await newToken(app, ada.cookie, { name: 'Revoked' });
    expect((await deleteToken(app, revoked.id, { cookie: ada.cookie })).statusCode).toBe(204);
    const expired = await newToken(app, ada.cookie, { name: 'Expired', expiresInDays: 1 });
    db.update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(apiTokens.id, expired.id))
      .run();

    const lastChar = token.at(-1) === '0' ? '1' : '0';
    const bodies: unknown[] = [];
    const expectRejected = async (value: string) => {
      const response = await listVehicles(app, bearer(value));
      expectProblem(response, 401);
      bodies.push(response.json());
    };
    await expectRejected('ikv_not-a-token');
    await expectRejected(`ikv_${'0'.repeat(80)}`);
    await expectRejected(token.slice(0, -1) + lastChar);
    await expectRejected(revoked.token);
    await expectRejected(expired.token);

    const disable = (action: 'disable' | 'enable') =>
      app.inject({
        method: 'POST',
        url: `/api/admin/users/${ada.id}/${action}`,
        headers: { cookie: admin.cookie },
      });
    expect((await disable('disable')).statusCode).toBe(200);
    await expectRejected(token);

    expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);
    expect(bodies[0]).toMatchObject({ status: 401, detail: 'Invalid API token' });

    expect((await disable('enable')).statusCode).toBe(200);
    expect((await listVehicles(app, bearer(token))).statusCode).toBe(200);
  });

  it('compares the verifier in constant time', async () => {
    const { app, ada } = await setup();
    const { token } = await newToken(app, ada.cookie);
    const timingSafeEqual = vi.spyOn(crypto, 'timingSafeEqual');

    expect((await listVehicles(app, bearer(token))).statusCode).toBe(200);
    expect(timingSafeEqual).toHaveBeenCalled();
  });
});

describe('routes closed to API tokens', () => {
  it('forbids admin routes even for an admin', async () => {
    const { app, admin } = await setup();
    const { token } = await newToken(app, admin.cookie);

    expectProblem(await app.inject({ method: 'GET', url: '/api/admin/users', headers: bearer(token) }), 403);
    expectProblem(
      await app.inject({ method: 'POST', url: '/api/admin/jobs/reminders/run', headers: bearer(token) }),
      403,
    );
    // The same admin with a session gets in.
    const withSession = await app.inject({
      method: 'GET',
      url: '/api/admin/users',
      headers: { cookie: admin.cookie },
    });
    expect(withSession.statusCode).toBe(200);
  });

  it('forbids managing tokens with a token', async () => {
    const { app, db, ada } = await setup();
    const { id, token } = await newToken(app, ada.cookie);
    const rowsBefore = tokenRows(db).map(({ lastUsedAt: _lastUsedAt, ...row }) => row);

    expectProblem(await createToken(app, bearer(token), { name: 'Another' }), 403);
    expectProblem(await createToken(app, bearer(token), { name: '' }), 403);
    expectProblem(await listTokens(app, bearer(token)), 403);
    expectProblem(await deleteToken(app, id, bearer(token)), 403);

    expect(tokenRows(db).map(({ lastUsedAt: _lastUsedAt, ...row }) => row)).toEqual(rowsBefore);
  });

  it('forbids account routes', async () => {
    const { app, db, ada } = await setup();
    const { token } = await newToken(app, ada.cookie);
    const headers = { ...bearer(token), origin: ORIGIN };

    expectProblem(
      await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers,
        payload: { currentPassword: PASSWORD, newPassword: 'another-horse-battery' },
      }),
      403,
    );
    expectProblem(
      await app.inject({
        method: 'POST',
        url: '/api/auth/update-user',
        headers,
        payload: { name: 'Mallory' },
      }),
      403,
    );
    expectProblem(await app.inject({ method: 'GET', url: '/api/auth/get-session', headers }), 403);
    // Not even checked: an invalid token is forbidden too, not unauthorized.
    expectProblem(
      await app.inject({
        method: 'GET',
        url: '/api/auth/get-session',
        headers: bearer(`ikv_${'0'.repeat(80)}`),
      }),
      403,
    );

    expect((await signIn(app, ada.email)).statusCode).toBe(200);
    expect(db.select().from(user).where(eq(user.id, ada.id)).get()?.name).toBe('Ada');
  });

  it('counts token requests in the API rate limit', async () => {
    const { app, ada } = await setup();
    const { token } = await newToken(app, ada.cookie);
    // An IP of its own: the setup's requests do not consume this budget.
    const get = () =>
      app.inject({ method: 'GET', url: '/api/vehicles', headers: bearer(token), remoteAddress: '10.0.0.2' });

    for (let i = 0; i < 300; i++) {
      const response = await get();
      expect(response.statusCode).toBe(200);
    }
    const limited = await get();
    expect(limited.statusCode).toBe(429);
  });
});
