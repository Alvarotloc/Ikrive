import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIGRATIONS_FOLDER } from '@ikrive/db';
import { hashPassword } from 'better-auth/crypto';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createDb, runMigrations } from '../src/db/client';
import * as schema from '../src/db/schema';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import {
  authRows,
  CookieJar,
  createFakeIdp,
  errorUrl,
  ISSUER,
  OIDC_ENV,
  SUCCESS_URL,
  type TestApp,
  type TestDb,
} from './oidc-provider';

/** The migrations of the previous version: the journal up to `0014`. */
function previousMigrations(): string {
  const folder = mkdtempSync(join(tmpdir(), 'ikrive-migrations-'));
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  const path = join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(path, 'utf8')) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter(({ idx }) => idx <= 14);
  writeFileSync(path, JSON.stringify(journal));
  return folder;
}

const PREVIOUS = previousMigrations();
const migratePrevious = (db: TestDb) => migrate(db, { migrationsFolder: PREVIOUS });
const SUBJECT = `${ISSUER}|subject-1`;

/** A database of the previous version with two users, and an app on it. */
async function createPrevious() {
  const db = createDb(':memory:');
  migratePrevious(db);
  const idp = createFakeIdp();
  const config = loadConfig({
    ...OIDC_ENV,
    NODE_ENV: 'test',
    BASE_URL: TEST_BASE_URL,
    DATA_DIR: mkdtempSync(join(tmpdir(), 'ikrive-test-')),
  });
  const app = await buildApp({ config, db, fetch: idp.fetch });
  await app.ready();
  for (const id of ['ada', 'bea']) {
    db.insert(schema.user)
      .values({ id, name: id, email: `${id}@example.com`, emailVerified: true })
      .run();
    db.insert(schema.userSettings).values({ userId: id }).run();
  }
  return { app, db, idp };
}

const addOidc = (db: TestDb, id: string, userId: string, accountId = SUBJECT, providerId = 'oidc') =>
  db.insert(schema.account).values({ id, providerId, accountId, userId }).run();

/** A password account, with its id as the password unless given. */
async function addPassword(
  db: TestDb,
  id: string,
  userId: string,
  accountId = userId,
  password = `pass-${id}`,
) {
  db.insert(schema.account)
    .values({ id, providerId: 'credential', accountId, userId, password: await hashPassword(password) })
    .run();
}

const accountRows = (db: TestDb) =>
  db.$client.prepare('SELECT * FROM account ORDER BY rowid').all() as Record<string, unknown>[];
const accountIds = (db: TestDb) => accountRows(db).map(({ id }) => id);

/** Which of `passwords` let the user in. */
async function workingPasswords(app: TestApp, user: string, passwords: string[]) {
  const working: string[] = [];
  for (const password of passwords) {
    const { statusCode } = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: TEST_BASE_URL },
      payload: { email: `${user}@example.com`, password },
    });
    if (statusCode === 200) working.push(password);
  }
  return working;
}

describe('unique index of the accounts', () => {
  it('rejects a repeated identity', async () => {
    const { app, db } = await createTestApp();
    await signUp(app);
    const userId = authRows(db).users[0]?.id ?? '';
    const before = authRows(db);
    expect(() => addOidc(db, 'a', userId, userId, 'credential')).toThrow(
      'UNIQUE constraint failed: account.provider_id, account.account_id',
    );
    expect(authRows(db)).toEqual(before);
    // Only the pair is unique.
    addOidc(db, 'b', userId, userId);
    addOidc(db, 'c', userId, 'other');
    expect(accountIds(db)).toHaveLength(3);
  });

  it('stays readable by the previous version', async () => {
    const { app, db } = await createPrevious();
    runMigrations(db);
    const applied = () => db.$client.prepare('SELECT hash FROM __drizzle_migrations').all();
    const migrations = applied();

    migratePrevious(db);
    expect(applied()).toEqual(migrations);
    expect((await signUp(app, 'new@example.com')).response.statusCode).toBe(200);
    const before = { ...authRows(db), accounts: accountRows(db) };

    runMigrations(db);
    expect(applied()).toEqual(migrations);
    expect({ ...authRows(db), accounts: accountRows(db) }).toEqual(before);
  });
});

describe('keeps one row per identity', () => {
  it('in every case at once, without touching the others', async () => {
    const { db } = await createPrevious();
    addOidc(db, 'same-2', 'ada', 'same');
    addOidc(db, 'same-1', 'ada', 'same');
    addOidc(db, 'shared-1', 'ada', 'shared');
    addOidc(db, 'shared-2', 'bea', 'shared');
    addOidc(db, 'single', 'bea', 'single');
    // The same text in another provider is another identity.
    addOidc(db, 'other-provider', 'bea', 'shared', 'other');
    await addPassword(db, 'own-2', 'ada');
    await addPassword(db, 'own-1', 'ada');
    await addPassword(db, 'own-bea', 'bea');
    await addPassword(db, 'foreign', 'ada', 'bea');
    await addPassword(db, 'strange', 'bea', 'not-repeated');
    const before = accountRows(db);

    runMigrations(db);
    const kept = ['same-2', 'single', 'other-provider', 'own-2', 'own-bea', 'foreign', 'strange'];
    expect(accountRows(db)).toEqual(
      before
        .filter(({ id }) => kept.includes(String(id)))
        .map((row) => (row.id === 'foreign' ? { ...row, account_id: 'foreign' } : row)),
    );
  });

  it.each([
    ['alone', 'ghost', false],
    ['with its own', 'ghost', true],
    ["with another user's", 'bea', false],
  ])('keeps the two passwords of a user that are not its own: %s', async (_name, accountId, own) => {
    const { app, db } = await createPrevious();
    await addPassword(db, 'strange-2', 'ada', accountId);
    await addPassword(db, 'strange-1', 'ada', accountId);
    if (own) await addPassword(db, 'own', 'ada');
    await addPassword(db, 'bea', 'bea');
    const passwords = ['strange-1', 'strange-2', 'own', 'bea'].map((id) => `pass-${id}`);
    const logins = async () => ({
      ada: await workingPasswords(app, 'ada', passwords),
      bea: await workingPasswords(app, 'bea', passwords),
    });
    const expected = { ada: own ? ['pass-own'] : [], bea: ['pass-bea'] };
    expect(await logins()).toEqual(expected);
    const before = accountRows(db);

    runMigrations(db);
    expect(accountRows(db)).toEqual(
      before.map((row) => (String(row.id).startsWith('strange') ? { ...row, account_id: row.id } : row)),
    );
    expect(await logins()).toEqual(expected);
  });
});

describe('access after the migration', () => {
  it.each([
    ['lower', 'b', 'a'],
    ['higher', 'a', 'b'],
  ])('keeps the password that worked: %s id in the second one', async (_name, first, second) => {
    const { app, db } = await createPrevious();
    await addPassword(db, first, 'ada', 'ada', 'the first password');
    await addPassword(db, second, 'ada', 'ada', 'the second password');
    const passwords = ['the first password', 'the second password'];
    expect(await workingPasswords(app, 'ada', passwords)).toEqual(['the first password']);

    runMigrations(db);
    expect(await workingPasswords(app, 'ada', passwords)).toEqual(['the first password']);
    expect(accountIds(db)).toEqual([first]);
  });

  it('keeps the identity repeated in one user', async () => {
    const { app, db, idp } = await createPrevious();
    addOidc(db, 'b', 'ada');
    addOidc(db, 'a', 'ada');
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('provider_error'));

    runMigrations(db);
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).sessions).toMatchObject([{ userId: 'ada' }]);
    expect(accountIds(db)).toEqual(['b']);
  });

  it('frees an identity shared by two users', async () => {
    const { app, db, idp } = await createPrevious();
    await addPassword(db, 'ada', 'ada');
    addOidc(db, 'shared-1', 'ada');
    addOidc(db, 'shared-2', 'bea');
    idp.claims.email = 'ada@example.com';
    expect(await new CookieJar().login(app, idp)).toBe(errorUrl('provider_error'));
    const before = authRows(db);
    const settings = db.select().from(schema.userSettings).all();

    runMigrations(db);
    // Nobody gets in with it, and the users and the rest of their rows are untouched.
    expect(authRows(db)).toEqual({
      ...before,
      accounts: before.accounts.filter(({ id }) => id === 'ada'),
    });
    expect(db.select().from(schema.userSettings).all()).toEqual(settings);

    const verify = (emailVerified: boolean) => db.update(schema.user).set({ emailVerified }).run();
    for (const [provider, local] of [
      [false, true],
      [true, false],
    ] as const) {
      idp.claims.email_verified = provider;
      verify(local);
      const jar = new CookieJar();
      expect(await jar.login(app, idp)).toBe(errorUrl('account_not_linked'));
      expect(jar.name('session_token')).toBeUndefined();
      expect(accountIds(db)).toEqual(['ada']);
    }

    idp.claims.email_verified = true;
    verify(true);
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(authRows(db).accounts).toMatchObject([
      { id: 'ada' },
      { providerId: 'oidc', accountId: SUBJECT, userId: 'ada' },
    ]);
    expect(authRows(db).users).toHaveLength(2);
  });

  it.each([
    ['before', ['dormant', 'own']],
    ['after', ['own', 'dormant']],
  ])("activates no password: inserted %s the owner's", async (_name, order) => {
    const { app, db } = await createPrevious();
    // A password of Bea under the id of Ada: Better Auth does not accept it for either.
    for (const id of order) await addPassword(db, id, id === 'own' ? 'ada' : 'bea', 'ada');
    const passwords = ['pass-own', 'pass-dormant'];
    const hash = accountRows(db).find(({ id }) => id === 'dormant')?.password;
    const check = async () => {
      expect(await workingPasswords(app, 'ada', passwords)).toEqual(['pass-own']);
      expect(await workingPasswords(app, 'bea', passwords)).toEqual([]);
    };
    await check();

    runMigrations(db);
    await check();
    expect(accountIds(db)).toEqual(order);
    expect(accountRows(db)).toContainEqual(
      expect.objectContaining({ id: 'dormant', user_id: 'bea', account_id: 'dormant', password: hash }),
    );
  });
});
