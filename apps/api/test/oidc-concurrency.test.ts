import { request as httpRequest } from 'node:http';
import type { Socket } from 'node:net';
import { eq, sql } from 'drizzle-orm';
import { decodeJwt } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import * as schema from '../src/db/schema';
import type { LogStream } from '../src/lib/logging';
import { listenRaw, signUp, TEST_BASE_URL } from './helpers';
import {
  appErrorUrl,
  authRows,
  CookieJar,
  createOidcApp,
  errorUrl,
  type FakeIdp,
  ISSUER,
  LINKED_URL,
  linkErrorUrl,
  OIDC_ENV,
  pkce,
  SUCCESS_URL,
  type TestApp,
  type TestDb,
} from './oidc-provider';

interface Identity {
  sub: string;
  email: string;
  email_verified: boolean;
}
const identity = (sub: string, email = `${sub}@example.com`): Identity => ({
  sub,
  email,
  email_verified: true,
});

type Hold = (endpoint: 'token' | 'userinfo') => Promise<void> | void;

interface StartOptions {
  client?: 'web' | 'link' | 'app';
  jar?: CookieJar;
}

/**
 * An app whose provider answers a different identity to each login, found by its nonce and its access token
 * (the callbacks overtake each other). The email only comes from userinfo, the last request before writing,
 * and `hold` can retain the answers of the provider.
 */
async function createConcurrentApp(logStream?: LogStream) {
  const byNonce = new Map<unknown, Identity>();
  const byToken = new Map<unknown, Identity>();
  const control: { hold: Hold } = { hold: () => {} };

  function prepare(idp: FakeIdp) {
    idp.claims = {};
    idp.mapIdToken = (claims) => ({ ...claims, sub: byNonce.get(claims.nonce)?.sub });
    const { fetch } = idp;
    idp.fetch = async (input, init) => {
      const url = String(input);
      const response = await fetch(input, init);
      if (url.endsWith('/token')) {
        const tokens = (await response.clone().json()) as { id_token: string; access_token: string };
        const { nonce } = decodeJwt(tokens.id_token);
        byToken.set(`Bearer ${tokens.access_token}`, byNonce.get(nonce) as Identity);
        await control.hold('token');
      }
      if (url.endsWith('/userinfo')) {
        await control.hold('userinfo');
        return Response.json(byToken.get(new Headers(init?.headers).get('authorization')));
      }
      return response;
    };
  }
  const testApp = await createOidcApp({}, { prepare, logStream });

  /**
   * Starts the login of `who` and returns its callback. `link` starts the explicit link of the session of
   * `jar`, and `app` the login of the app.
   */
  async function start(
    who: Identity,
    app = testApp.app,
    { client = 'web', jar = new CookieJar() }: StartOptions = {},
  ) {
    const location =
      client === 'link'
        ? await jar.startLink(app)
        : client === 'app'
          ? await jar.startApp(app, pkce().challenge)
          : await jar.start(app);
    byNonce.set(new URL(location).searchParams.get('nonce'), who);
    const url = testApp.idp.authorize(location);
    return { jar, url, finish: () => jar.land(app, url) };
  }

  /** Ends several logins at once: none writes before all of them have the answer of userinfo. */
  async function finishTogether(logins: { finish: () => Promise<string> }[]) {
    let arrived = 0;
    let open = () => {};
    const everybody = new Promise<void>((resolve) => {
      open = resolve;
    });
    control.hold = (endpoint) => {
      if (endpoint !== 'userinfo') return;
      if (++arrived === logins.length) open();
      return everybody;
    };
    const pages = await Promise.all(logins.map(({ finish }) => finish()));
    expect(arrived).toBe(logins.length);
    control.hold = () => {};
    return pages;
  }

  return { ...testApp, control, start, finishTogether };
}

/** Retains the first answer of `endpoint`; the rest go through. */
function holdFirst(control: { hold: Hold }, endpoint: 'token' | 'userinfo') {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reached = new Promise<void>((resolve) => {
    control.hold = (current) => {
      if (current !== endpoint) return;
      control.hold = () => {};
      resolve();
      return released;
    };
  });
  return { reached, release };
}

const meStatus = async (app: TestApp, jar: CookieJar) =>
  (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: jar.header() } })).statusCode;

const oidcAccounts = (db: TestDb) => authRows(db).accounts.filter(({ providerId }) => providerId === 'oidc');

const settingsRows = (db: TestDb) => db.select().from(schema.userSettings).all();

/** A user with a password and a verified email. */
async function addLocalUser(app: TestApp, db: TestDb, email: string) {
  await signUp(app, email);
  db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.email, email)).run();
}

let opened: TestApp | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

describe('simultaneous logins', () => {
  it.each([
    ['the same email', 'grace@example.com'],
    ['another email', 'other@example.com'],
  ])('signs in both first logins: with %s', async (_name, email) => {
    const { app, db, start, finishTogether } = await createConcurrentApp();
    const logins = [
      await start(identity('subject-1', 'grace@example.com')),
      await start(identity('subject-1', email)),
    ];
    expect(await finishTogether(logins)).toEqual([SUCCESS_URL, SUCCESS_URL]);

    const { users, accounts, sessions } = authRows(db);
    expect(users).toHaveLength(1);
    expect(accounts).toMatchObject([{ accountId: `${ISSUER}|subject-1`, userId: users[0]?.id }]);
    expect(sessions.map(({ userId }) => userId)).toEqual([users[0]?.id, users[0]?.id]);
    expect(settingsRows(db)).toHaveLength(1);
    for (const { jar } of logins) expect(await meStatus(app, jar)).toBe(200);
  });

  it('links by email once', async () => {
    const { app, db, start, finishTogether } = await createConcurrentApp();
    await addLocalUser(app, db, 'grace@example.com');
    const before = authRows(db);
    const grace = identity('subject-1', 'grace@example.com');
    const logins = [await start(grace), await start(grace)];
    expect(await finishTogether(logins)).toEqual([SUCCESS_URL, SUCCESS_URL]);

    expect(authRows(db).users).toEqual(before.users);
    expect(oidcAccounts(db)).toMatchObject([
      { accountId: `${ISSUER}|subject-1`, userId: before.users[0]?.id },
    ]);
    expect(authRows(db).accounts).toHaveLength(2);
    expect(authRows(db).sessions).toHaveLength(before.sessions.length + 2);
    for (const { jar } of logins) expect(await meStatus(app, jar)).toBe(200);
  });

  it.each([
    ['the same user', false],
    ['another user', true],
  ])('links once: %s', async (_name, otherUser) => {
    const { app, db, start, finishTogether } = await createConcurrentApp();
    await signUp(app, 'grace@example.com');
    if (otherUser) await signUp(app, 'other@example.com');
    const signedIn = async (email: string) => {
      const jar = new CookieJar();
      await jar.signIn(app, email);
      return jar;
    };
    const second = otherUser ? 'other@example.com' : 'grace@example.com';
    const before = authRows(db);
    const logins = [
      await start(identity('subject-1', 'grace@example.com'), app, {
        client: 'link',
        jar: await signedIn('grace@example.com'),
      }),
      await start(identity('subject-1', second), app, { client: 'link', jar: await signedIn(second) }),
    ];
    const pages = await finishTogether(logins);

    if (otherUser) expect([...pages].sort()).toEqual([LINKED_URL, linkErrorUrl('already_linked')].sort());
    else expect(pages).toEqual([LINKED_URL, LINKED_URL]);
    const linked = oidcAccounts(db);
    expect(linked).toHaveLength(1);
    const winner = pages.indexOf(LINKED_URL) === 0 ? 'grace@example.com' : second;
    expect(linked).toMatchObject([
      {
        accountId: `${ISSUER}|subject-1`,
        userId: authRows(db).users.find(({ email }) => email === winner)?.id,
      },
    ]);
    expect(authRows(db).users).toEqual(before.users);
    expect(authRows(db).sessions).toHaveLength(before.sessions.length + 2);
    for (const { jar } of logins) expect(await meStatus(app, jar)).toBe(200);
  });

  it.each([false, true])('makes a single admin (first sign-up fails: %s)', async (firstFails) => {
    const { app, db, start, finishTogether } = await createConcurrentApp();
    if (firstFails) {
      // Once, in the first INSERT whatever the order: `FAIL` keeps what the trigger has already changed.
      db.run(sql.raw('CREATE TABLE pending_failures AS SELECT 1 AS n'));
      db.run(
        sql.raw(`CREATE TRIGGER fail_once BEFORE INSERT ON account WHEN (SELECT n FROM pending_failures) > 0
          BEGIN UPDATE pending_failures SET n = 0; SELECT RAISE(FAIL, 'first sign-up'); END`),
      );
    }
    const logins = [];
    for (const name of ['a', 'b', 'c', 'd']) logins.push(await start(identity(name)));
    const pages = await finishTogether(logins);

    const created = firstFails ? 3 : 4;
    expect(pages.filter((page) => page === SUCCESS_URL)).toHaveLength(created);
    expect(pages.filter((page) => page === errorUrl('provider_error'))).toHaveLength(4 - created);
    // In the order in which they were created: the admin is the first one that could sign in.
    const users = db.select().from(schema.user).orderBy(sql`rowid`).all();
    expect(users.map(({ role }) => role)).toEqual(['admin', ...Array(created - 1).fill('user')]);
    expect(oidcAccounts(db).map(({ userId }) => userId)).toEqual(users.map(({ id }) => id));
    for (const [index, { jar }] of logins.entries()) {
      expect(await meStatus(app, jar)).toBe(pages[index] === SUCCESS_URL ? 200 : 401);
    }
  });
});

describe('clash with the unique index', () => {
  /** Inserts the same identity, for `owner`, just before each OIDC account. */
  const clash = (db: TestDb, owner: string) =>
    db.run(
      sql.raw(`CREATE TRIGGER clash BEFORE INSERT ON account WHEN NEW.provider_id = 'oidc' BEGIN
        INSERT INTO account (id, provider_id, account_id, user_id, created_at, updated_at)
        VALUES ('clash', NEW.provider_id, NEW.account_id, '${owner}', 1, 1); END`),
    );

  it.each(['sign-up', 'link by email', 'link', 'app'] as const)(
    'survives the unique index: %s',
    async (kind) => {
      const { app, db, idp } = await createOidcApp();
      await addLocalUser(app, db, 'owner@example.com');
      if (kind === 'link by email' || kind === 'link') await addLocalUser(app, db, 'grace@example.com');
      const jar = new CookieJar();
      if (kind === 'link') await jar.signIn(app, 'grace@example.com');
      const owner = authRows(db).users.find(({ email }) => email === 'owner@example.com');
      const before = { ...authRows(db), settings: settingsRows(db) };
      clash(db, owner?.id ?? '');
      /** The whole flow of `kind` in `browser`. */
      const login = (browser: CookieJar) =>
        kind === 'link'
          ? browser.link(app, idp)
          : kind === 'app'
            ? browser.loginApp(app, idp, pkce().challenge)
            : browser.login(app, idp);
      const failed = { link: linkErrorUrl, app: appErrorUrl }[kind as 'link' | 'app'] ?? errorUrl;
      expect(await login(jar)).toBe(failed('provider_error'));
      expect({ ...authRows(db), settings: settingsRows(db) }).toEqual(before);
      if (kind === 'link') expect(await meStatus(app, jar)).toBe(200);
      else expect(jar.name('session_token')).toBeUndefined();

      db.run(sql.raw('DROP TRIGGER clash'));
      const retry = kind === 'link' ? jar : new CookieJar();
      const page = await login(retry);
      if (kind === 'link') expect(page).toBe(LINKED_URL);
      else if (kind === 'app') expect(page).toMatch(/\/app-login#code=[\w-]{43}$/);
      else expect(page).toBe(SUCCESS_URL);
      if (kind !== 'app') expect(await meStatus(app, retry)).toBe(200);
      expect(authRows(db).users).toHaveLength(2);
      expect(oidcAccounts(db)).toHaveLength(1);
    },
  );

  it('keeps the answer and gives the turn back when the user cannot be deleted', async () => {
    const lines: string[] = [];
    const { app, db, idp } = await createOidcApp(
      {},
      { logStream: { write: (line) => void lines.push(line) } },
    );
    await addLocalUser(app, db, 'owner@example.com');
    clash(db, authRows(db).users[0]?.id ?? '');
    db.run(
      sql.raw(
        `CREATE TRIGGER keep_user BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT, 'secret-value'); END`,
      ),
    );
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('provider_error'));
    const left = authRows(db).users.find(({ email }) => email === 'grace@example.com');
    expect(left).toBeDefined();
    const logged = lines.filter((line) => line.includes('A user without an account could not be deleted'));
    expect(logged.map((line) => JSON.parse(line))).toMatchObject([{ level: 50, reason: expect.any(String) }]);
    for (const value of ['secret-value', left?.id ?? '', 'grace@example.com', 'subject-1']) {
      expect(logged.join()).not.toContain(value);
    }

    db.run(sql.raw('DROP TRIGGER clash'));
    idp.claims = { ...identity('subject-2') };
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
  });

  it('leaves no user behind with two servers', async () => {
    const { app, db, idp, dataDir, start, finishTogether } = await createConcurrentApp();
    const config = loadConfig({
      ...OIDC_ENV,
      NODE_ENV: 'test',
      BASE_URL: TEST_BASE_URL,
      DATA_DIR: dataDir,
    });
    const other = await buildApp({ config, db, fetch: idp.fetch });
    await other.ready();
    const logins = [
      await start(identity('subject-1', 'grace@example.com'), app),
      await start(identity('subject-1', 'other@example.com'), other),
    ];
    const pages = await finishTogether(logins);
    expect([...pages].sort()).toEqual([SUCCESS_URL, errorUrl('provider_error')]);

    const { users, accounts, sessions } = authRows(db);
    expect(users).toHaveLength(1);
    expect(accounts).toMatchObject([{ accountId: `${ISSUER}|subject-1`, userId: users[0]?.id }]);
    expect(sessions).toMatchObject([{ userId: users[0]?.id }]);
    expect(settingsRows(db)).toMatchObject([{ userId: users[0]?.id }]);
  });
});

describe('waiting for the provider', () => {
  it.each(['token', 'userinfo'] as const)(
    "does not wait for another login's provider: %s",
    async (endpoint) => {
      const { db, control, start } = await createConcurrentApp();
      const slow = await start(identity('slow'));
      const { reached, release } = holdFirst(control, endpoint);
      const page = slow.finish();
      await reached;

      const fast = await start(identity('fast'));
      expect(await fast.finish()).toBe(SUCCESS_URL);
      expect(authRows(db).users).toMatchObject([{ email: 'fast@example.com', role: 'admin' }]);

      release();
      expect(await page).toBe(SUCCESS_URL);
      expect(authRows(db).users).toHaveLength(2);
    },
  );

  it('finishes the request of a client that left', async () => {
    const { app, db, control, start } = await createConcurrentApp();
    opened = app;
    const { port } = await listenRaw(app);
    const closed = new Promise<void>((resolve) => {
      app.server.once('connection', (socket: Socket) => socket.once('close', () => resolve()));
    });
    const { jar, url } = await start(identity('gone'));
    const { reached, release } = holdFirst(control, 'userinfo');
    const { pathname, search } = new URL(url);
    const client = httpRequest({
      host: '127.0.0.1',
      port,
      path: `${pathname}${search}`,
      headers: { cookie: jar.header() },
    });
    client.on('error', () => {});
    client.end();
    await reached;
    client.destroy();
    await closed;
    expect(authRows(db).users).toEqual([]);

    release();
    await vi.waitFor(() => expect(authRows(db).sessions).toHaveLength(1));
    expect(oidcAccounts(db)).toMatchObject([{ accountId: `${ISSUER}|gone` }]);

    const next = await start(identity('next'));
    expect(await next.finish()).toBe(SUCCESS_URL);
    expect(
      authRows(db)
        .users.map(({ role }) => role)
        .sort(),
    ).toEqual(['admin', 'user']);
  });
});
