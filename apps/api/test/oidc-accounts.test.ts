import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema';
import { signUp, TEST_BASE_URL } from './helpers';
import {
  authRows,
  CookieJar,
  createOidcApp,
  errorUrl,
  type FakeIdp,
  SUCCESS_URL,
  type TestApp,
  type TestDb,
} from './oidc-provider';

const EMPTY = { users: [], accounts: [], sessions: [] };
const LOCAL_EMAIL = 'ada@example.com';

const userByEmail = (db: TestDb, email: string) =>
  db.select().from(schema.user).where(eq(schema.user.email, email)).get();

const disable = (db: TestDb, email: string) =>
  db.update(schema.user).set({ disabledAt: new Date() }).where(eq(schema.user.email, email)).run();

const verify = (db: TestDb, email: string) =>
  db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.email, email)).run();

const meStatus = async (app: TestApp, cookie: string) =>
  (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).statusCode;

const passwordStatus = async (app: TestApp, email: string) =>
  (
    await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: TEST_BASE_URL },
      payload: { email, password: 'correct-horse-battery' },
    })
  ).statusCode;

/** Claims of an identity that nobody has linked yet, with the email of the local account. */
const localIdentity = (verification: Record<string, unknown> = { email_verified: true }) => ({
  sub: 'subject-ada',
  email: LOCAL_EMAIL,
  ...verification,
});

describe('sign-up', () => {
  it.each(['true', 'false'])('makes the first OIDC user admin (DISABLE_SIGNUP=%s)', async (value) => {
    const { app, db, idp } = await createOidcApp({ DISABLE_SIGNUP: value });
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).users).toMatchObject([{ email: 'grace@example.com', role: 'admin' }]);

    if (value === 'true') return;
    idp.claims = { sub: 'subject-2', email: 'second@example.com', email_verified: true };
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(userByEmail(db, 'second@example.com')?.role).toBe('user');
  });

  it('rejects an OIDC user without an account when sign-up is disabled', async () => {
    const { app, db, idp } = await createOidcApp({ DISABLE_SIGNUP: 'true' });
    // The first user is created and linked; from then on, only that identity gets in.
    await new CookieJar().login(app, idp);
    const linked = idp.claims;
    const before = authRows(db);

    for (const verified of [true, false]) {
      idp.claims = { sub: 'subject-2', email: 'second@example.com', email_verified: verified };
      const jar = new CookieJar();
      expect(await jar.login(app, idp)).toBe(errorUrl('signup_disabled'));
      expect(jar.name('session_token')).toBeUndefined();
      expect(authRows(db)).toEqual(before);
    }

    idp.claims = linked;
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);
    expect(await meStatus(app, jar.header())).toBe(200);
    expect(authRows(db).users).toEqual(before.users);
  });

  it('links a verified identity when sign-up is disabled', async () => {
    const { app, db, idp } = await createOidcApp({ DISABLE_SIGNUP: 'true' });
    await signUp(app, LOCAL_EMAIL);
    verify(db, LOCAL_EMAIL);
    idp.claims = localIdentity();
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).users).toHaveLength(1);
  });

  it('keeps the answer of the email sign-up when it is disabled', async () => {
    const { app } = await createOidcApp({ DISABLE_SIGNUP: 'true' });
    expect((await signUp(app, LOCAL_EMAIL)).response.statusCode).toBe(200);
    const { response } = await signUp(app, 'second@example.com');
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ message: 'Sign-up is disabled on this instance' });
  });

  it('creates an unverified account from an unverified email', async () => {
    const { app, db, idp } = await createOidcApp();
    idp.claims.email_verified = false;
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);
    expect(await meStatus(app, jar.header())).toBe(200);
    expect(authRows(db).users).toMatchObject([{ email: 'grace@example.com', emailVerified: false }]);

    // Another identity with that email does not get into the account.
    idp.claims = { ...idp.claims, sub: 'subject-2', email_verified: true };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('account_not_linked'));
    expect(authRows(db).accounts).toHaveLength(1);
  });

  it('marks the account verified when its linked identity is', async () => {
    const { app, db, idp } = await createOidcApp();
    idp.claims.email_verified = false;
    await new CookieJar().login(app, idp);
    idp.claims.email_verified = true;
    await new CookieJar().login(app, idp);
    expect(authRows(db).users).toMatchObject([{ email: 'grace@example.com', emailVerified: true }]);
  });

  it('does not mark the account verified with another email', async () => {
    const { app, db, idp } = await createOidcApp();
    idp.claims.email_verified = false;
    await new CookieJar().login(app, idp);
    idp.claims = { ...idp.claims, email: 'other@example.com', email_verified: true };
    await new CookieJar().login(app, idp);
    expect(authRows(db).users).toMatchObject([{ email: 'grace@example.com', emailVerified: false }]);
  });
});

describe('linking', () => {
  const verifications: [Record<string, unknown>, boolean][] = [
    [{ email_verified: true }, true],
    [{ email_verified: false }, false],
    [{ email_verified: 'true' }, false],
    [{ email_verified: 'false' }, false],
    [{ email_verified: 1 }, false],
    [{}, false],
    [{ emailVerified: true }, false],
    [{ email_verified: false, emailVerified: true }, false],
  ];
  const cases = verifications.flatMap(([claims, byProvider]) =>
    [true, false].map((local) => ({ claims, local, linked: byProvider && local })),
  );

  it.each(cases)(
    'links by email only when both sides are verified: $claims, local $local',
    async ({ claims, local, linked }) => {
      const { app, db, idp } = await createOidcApp();
      await signUp(app, LOCAL_EMAIL);
      if (local) verify(db, LOCAL_EMAIL);
      const before = authRows(db);
      idp.claims = localIdentity(claims);
      const jar = new CookieJar();
      expect(await jar.login(app, idp)).toBe(linked ? SUCCESS_URL : errorUrl('account_not_linked'));

      const after = authRows(db);
      if (!linked) {
        expect(after).toEqual(before);
        expect(jar.name('session_token')).toBeUndefined();
        return;
      }
      expect(after.users).toEqual(before.users);
      expect(after.accounts).toHaveLength(2);
      // The password is the same one and still works.
      expect(after.accounts).toContainEqual(before.accounts[0]);
      expect(after.accounts.find(({ providerId }) => providerId === 'oidc')).toMatchObject({
        accountId: `${idp.issuer}|subject-ada`,
        userId: before.users[0]?.id,
      });
      expect(after.sessions).toHaveLength(before.sessions.length + 1);
      expect(await passwordStatus(app, LOCAL_EMAIL)).toBe(200);
    },
  );

  it('matches the email whatever its case', async () => {
    const { app, db, idp } = await createOidcApp();
    await signUp(app, LOCAL_EMAIL);
    idp.claims = { ...localIdentity(), email: 'ADA@Example.com' };
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('account_not_linked'));
    expect(authRows(db).users).toHaveLength(1);
  });

  it('does not change the password or sessions of the pre-registered account', async () => {
    const { app, db, idp } = await createOidcApp();
    // Someone registered the victim's email before; the victim arrives with a verified identity.
    const { cookie } = await signUp(app, LOCAL_EMAIL);
    const before = authRows(db);
    idp.claims = localIdentity();
    for (let i = 0; i < 2; i++) {
      expect(await new CookieJar().login(app, idp)).toBe(errorUrl('account_not_linked'));
    }
    expect(authRows(db)).toEqual(before);
    expect(await meStatus(app, cookie)).toBe(200);
    expect(await passwordStatus(app, LOCAL_EMAIL)).toBe(200);
  });

  it('does not link the identity to the session of the browser', async () => {
    const { app, db, idp } = await createOidcApp();
    await signUp(app, LOCAL_EMAIL);
    // A session of the browser does not link the identity that comes back from the provider.
    const { cookie } = await signUp(app, 'other@example.com');
    const [name = '', value = ''] = cookie.split(/=(.*)/s);
    const jar = new CookieJar();
    jar.cookies.set(name, encodeURIComponent(value));
    expect(await meStatus(app, jar.header())).toBe(200);
    idp.claims = { sub: 'subject-new', email: 'new@example.com', email_verified: true };
    expect(await jar.login(app, idp)).toBe(SUCCESS_URL);
    const created = userByEmail(db, 'new@example.com');
    const oidc = authRows(db).accounts.filter(({ providerId }) => providerId === 'oidc');
    expect(oidc).toMatchObject([{ userId: created?.id }]);
  });
});

describe('disabled accounts', () => {
  async function rejected(app: TestApp, db: TestDb, idp: FakeIdp, code: string) {
    const before = authRows(db);
    const jar = new CookieJar();
    expect(await jar.login(app, idp)).toBe(errorUrl(code));
    expect(authRows(db)).toEqual(before);
    expect(jar.name('session_token')).toBeUndefined();
  }

  it.each([true, false])(
    'neither signs in nor links a disabled account: already linked (email verified: %s)',
    async (verified) => {
      const { app, db, idp } = await createOidcApp();
      idp.claims.email_verified = verified;
      await new CookieJar().login(app, idp);
      disable(db, 'grace@example.com');
      await rejected(app, db, idp, 'account_disabled');
      idp.claims.email = 'changed@example.com';
      await rejected(app, db, idp, 'account_disabled');
    },
  );

  it('does not verify the email of a disabled account', async () => {
    const { app, db, idp } = await createOidcApp();
    idp.claims.email_verified = false;
    await new CookieJar().login(app, idp);
    disable(db, 'grace@example.com');
    idp.claims.email_verified = true;
    await rejected(app, db, idp, 'account_disabled');
  });

  it.each([
    [true, true, 'account_disabled'],
    [true, false, 'account_not_linked'],
    [false, true, 'account_not_linked'],
    [false, false, 'account_not_linked'],
  ])(
    'neither signs in nor links a disabled account: by email (provider %s, local %s)',
    async (provider, local, code) => {
      const { app, db, idp } = await createOidcApp();
      await signUp(app, LOCAL_EMAIL);
      if (local) verify(db, LOCAL_EMAIL);
      disable(db, LOCAL_EMAIL);
      idp.claims = localIdentity({ email_verified: provider });
      await rejected(app, db, idp, code);
    },
  );

  it('keeps rejecting the password of a disabled account', async () => {
    const { app, db } = await createOidcApp();
    await signUp(app, LOCAL_EMAIL);
    disable(db, LOCAL_EMAIL);
    expect(await passwordStatus(app, LOCAL_EMAIL)).toBe(403);
  });
});

describe('provider tokens', () => {
  /** Every value of every table, as text. */
  function dump(db: TestDb): string {
    const tables = db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string;
    }[];
    return JSON.stringify(tables.map(({ name }) => db.$client.prepare(`SELECT * FROM "${name}"`).all()));
  }

  it('stores no provider tokens', async () => {
    const { app, db, idp } = await createOidcApp();
    expect(authRows(db)).toEqual(EMPTY);
    // Sign-up, new login and linking by email.
    await new CookieJar().login(app, idp);
    await new CookieJar().login(app, idp);
    await signUp(app, LOCAL_EMAIL);
    verify(db, LOCAL_EMAIL);
    idp.claims = localIdentity();
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);

    const oidc = authRows(db).accounts.filter(({ providerId }) => providerId === 'oidc');
    expect(oidc).toHaveLength(2);
    for (const account of oidc) {
      expect(account).toMatchObject({
        accessToken: null,
        refreshToken: null,
        idToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
      });
    }
    expect(idp.issued).toHaveLength(3 * 4);
    const content = dump(db);
    expect(content).toContain('grace@example.com');
    for (const value of idp.issued) expect(content).not.toContain(value);
  });
});
