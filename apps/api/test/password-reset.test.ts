import { createHash } from 'node:crypto';
import { format, inspect } from 'node:util';
import type { ApiTokenSecret } from '@ikrive/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { session, verification } from '../src/db/schema';
import type { LogStream } from '../src/lib/logging';
import { createTestApp, signUp, TEST_BASE_URL } from './helpers';
import { APP_ORIGIN, CookieJar, createFakeIdp, OIDC_ENV, type TestApp, type TestDb } from './oidc-provider';
import { type ReceivedMail, startSmtpServer } from './smtp-server';

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'new-horse-battery-staple';

const post = (
  app: TestApp,
  path: string,
  payload: object,
  headers: Record<string, string> = {},
  remoteAddress?: string,
) =>
  app.inject({
    method: 'POST',
    url: `/api/auth${path}`,
    headers: { origin: TEST_BASE_URL, ...headers },
    payload,
    remoteAddress,
  });

const request = (app: TestApp, email = EMAIL) => post(app, '/request-password-reset', { email });
const reset = (app: TestApp, token: string, newPassword = NEW_PASSWORD) =>
  post(app, '/reset-password', { token, newPassword });
const signIn = (app: TestApp, password: string, headers: Record<string, string> = {}) =>
  post(app, '/sign-in/email', { email: EMAIL, password }, headers);
const me = (app: TestApp, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: '/api/me', headers });

const rows = (db: TestDb) => db.select().from(verification).all();

/** The token of the link of the mail, which must be on its own line and exactly like this. */
function tokenOf(mail: ReceivedMail | undefined, baseUrl = TEST_BASE_URL): string {
  const line = mail?.text.split('\n').find((text) => text.includes('token='));
  const [url, token = ''] = line?.split('#token=') ?? [];
  expect(url).toBe(`${baseUrl}/reset-password`);
  expect(token).toMatch(/^[A-Za-z0-9]{24}$/);
  return token;
}

/** An app with SMTP and Ada's account, the first one: the admin. */
async function setup({
  env = {},
  smtp: smtpOptions,
  logStream,
}: {
  env?: Record<string, string>;
  smtp?: Parameters<typeof startSmtpServer>[0];
  logStream?: LogStream;
} = {}) {
  const smtp = await startSmtpServer(smtpOptions);
  const idp = createFakeIdp();
  const { app, db } = await createTestApp({ ...smtp.env, ...env }, { fetch: idp.fetch, logStream });
  const { response, cookie } = await signUp(app, EMAIL);
  expect(response.statusCode).toBe(200);
  const userId = (response.json() as { user: { id: string } }).user.id;

  /** Waits until that many mails have arrived in total and returns them. */
  const mails = (total: number) =>
    vi.waitFor(() => {
      expect(smtp.mails).toHaveLength(total);
      return smtp.mails;
    });
  /** Asks for a link and returns its token, once the mail arrives. */
  const askLink = async () => {
    const before = smtp.mails.length;
    expect((await request(app)).statusCode).toBe(200);
    return tokenOf((await mails(before + 1)).at(-1));
  };
  return { app, db, smtp, idp, cookie, userId, mails, askLink };
}

const expectInvalidToken = (response: Awaited<ReturnType<typeof reset>>) => {
  expect(response.statusCode).toBe(400);
  expect(response.json()).toMatchObject({ code: 'INVALID_TOKEN' });
};

afterEach(() => vi.restoreAllMocks());

describe('password reset', () => {
  it('sends a single-use link and only the new password signs in', async () => {
    const { app, db, cookie, mails, askLink } = await setup();
    const token = await askLink();
    const [mail] = await mails(1);
    expect(mail?.to).toEqual([EMAIL]);
    expect(mail?.headers.to).toBe(EMAIL);
    expect(mail?.headers.subject).toBe('Ikrive: restablece tu contraseña');
    expect(mail?.text).toContain('Caduca en 1 hora');

    expect((await reset(app, token)).statusCode).toBe(200);
    expect((await signIn(app, PASSWORD)).statusCode).toBe(401);
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
    expectInvalidToken(await reset(app, token, 'another-horse-battery'));
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
    expectInvalidToken(await reset(app, 'x'.repeat(24)));
    expect(rows(db)).toEqual([]);
    expect((await me(app, { cookie })).statusCode).toBe(401);

    // Used twice at once: only one of them changes the password.
    const raced = await askLink();
    const results = await Promise.all([
      reset(app, raced, 'first-horse-battery'),
      reset(app, raced, 'second-horse-battery'),
    ]);
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400]);
    const [winner, loser] =
      results[0].statusCode === 200
        ? ['first-horse-battery', 'second-horse-battery']
        : ['second-horse-battery', 'first-horse-battery'];
    expect((await signIn(app, winner)).statusCode).toBe(200);
    expect((await signIn(app, loser)).statusCode).toBe(401);
  });

  it('writes in the language of the account and links to BASE_URL', async () => {
    const { app, cookie, mails } = await setup();
    const settings = await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      headers: { cookie },
      payload: { locale: 'en' },
    });
    expect(settings.statusCode).toBe(200);
    await request(app);
    const [mail] = await mails(1);
    expect(mail?.headers.subject).toBe('Ikrive: reset your password');
    expect(mail?.text).toContain('It expires in 1 hour');
    expect(mail?.text).toContain('If it was not you, ignore this email');

    const other = await startSmtpServer();
    const { app: https } = await createTestApp({ ...other.env, BASE_URL: 'https://ikrive.example.com/' });
    expect((await signUp(https, EMAIL)).response.statusCode).toBe(200);
    const origin = 'https://ikrive.example.com';
    await post(https, '/request-password-reset', { email: EMAIL }, { origin });
    await vi.waitFor(() => expect(other.mails).toHaveLength(1));
    tokenOf(other.mails[0], origin);
  });

  it('keeps the link after a password out of the limits', async () => {
    const { app, askLink } = await setup();
    const token = await askLink();
    for (const [length, code] of [
      [7, 'PASSWORD_TOO_SHORT'],
      [129, 'PASSWORD_TOO_LONG'],
    ] as const) {
      const response = await reset(app, token, 'x'.repeat(length));
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code });
    }
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
    expect((await reset(app, token)).statusCode).toBe(200);
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('rejects an expired link', async () => {
    const { app, db, askLink } = await setup();
    const before = Date.now();
    const token = await askLink();
    const after = Date.now();
    const [row] = rows(db);
    // One hour from when it was created.
    expect(row?.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 3_600_000);
    expect(row?.expiresAt.getTime()).toBeLessThanOrEqual(after + 3_600_000);

    db.update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .run();
    expectInvalidToken(await reset(app, token));
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
  });

  it('ignores the host and rejects a foreign redirectTo', async () => {
    const { app, smtp, mails } = await setup();
    const forged = { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' };
    const trusted = { email: EMAIL, redirectTo: `${TEST_BASE_URL}/elsewhere` };
    const accepted = await Promise.all([
      post(app, '/request-password-reset', { email: EMAIL }, forged),
      post(app, '/request-password-reset', trusted),
    ]);
    expect(accepted.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    for (const mail of await mails(2)) {
      tokenOf(mail);
      expect(mail.text).not.toMatch(/evil|elsewhere/);
    }

    const redirectTo = 'https://evil.example/reset';
    const rejected = await Promise.all(
      [EMAIL, 'nobody@example.com'].map((email) =>
        post(app, '/request-password-reset', { email, redirectTo }),
      ),
    );
    expect(rejected.map(({ statusCode }) => statusCode)).toEqual([403, 403]);
    expect(rejected[0]?.body).toBe(rejected[1]?.body);
    expect(smtp.connections()).toBe(2);
  });

  it('stores only a hash, which is not a valid token', async () => {
    const { app, db, userId, askLink } = await setup();
    const token = await askLink();
    const stored = rows(db);
    expect(stored).toHaveLength(1);
    const identifier = createHash('sha256').update(`reset-password:${token}`).digest('base64url');
    expect(stored[0]).toMatchObject({ identifier, value: userId });
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(JSON.stringify(stored)).not.toContain('reset-password:');

    expectInvalidToken(await reset(app, identifier));
    expect((await reset(app, token)).statusCode).toBe(200);
  });

  it('never logs the token', async () => {
    const calls: unknown[][] = [];
    for (const method of ['error', 'warn', 'info', 'log', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void calls.push(args));
    }
    const lines: string[] = [];
    const { app, askLink } = await setup({
      env: { LOG_LEVEL: 'trace' },
      logStream: { write: (line) => void lines.push(line) },
    });
    const token = await askLink();
    expect((await reset(app, token, 'short')).statusCode).toBe(400);
    expect((await reset(app, token)).statusCode).toBe(200);
    expectInvalidToken(await reset(app, token));
    await request(app, 'nobody@example.com');

    const output = lines.join('') + calls.map((args) => format(...args) + inspect(args)).join('\n');
    // Both were captured.
    expect(output).toContain('/api/auth/reset-password');
    expect(output).toContain('User not found');
    expect(output).not.toContain(token);
    expect(output).not.toContain(createHash('sha256').update(`reset-password:${token}`).digest('base64url'));
  });

  it('answers the same whether the account exists or not', async () => {
    const { app, db, idp, smtp, cookie } = await setup({ env: OIDC_ENV });
    // Another account for each case. The one of OIDC has no password.
    const accounts = { disabled: 'disabled@example.com', capped: 'capped@example.com' };
    const disabled = await signUp(app, accounts.disabled);
    await signUp(app, accounts.capped);
    await untilOidc(app);
    await new CookieJar().login(app, idp);
    const disabledId = (disabled.response.json() as { user: { id: string } }).user.id;
    await setDisabled(app, cookie, disabledId, 'disable');
    await Promise.all([1, 2, 3].map(() => request(app, accounts.capped)));
    await vi.waitFor(() => expect(smtp.mails).toHaveLength(3));
    expect(rows(db)).toHaveLength(3);

    const emails = [EMAIL, 'nobody@example.com', accounts.disabled, 'grace@example.com', accounts.capped];
    const answers = await Promise.all(
      emails.map(async (email, i) => {
        const start = performance.now();
        // Its own IP: the headers of the general limit count per client.
        const response = await post(app, '/request-password-reset', { email }, {}, `10.9.0.${i}`);
        const elapsed = performance.now() - start;
        const { date: _date, ...headers } = response.headers;
        return { email, elapsed, answer: { status: response.statusCode, body: response.body, headers } };
      }),
    );
    expect(answers[0]?.answer.status).toBe(200);
    for (const { email, elapsed, answer } of answers) {
      expect(answer, email).toEqual(answers[0]?.answer);
      expect(elapsed, email).toBeGreaterThanOrEqual(300);
    }
    // Only the first one got a mail.
    await vi.waitFor(() => expect(smtp.mails).toHaveLength(4));
    expect(smtp.mails.at(-1)?.to).toEqual([EMAIL]);
    expect(smtp.connections()).toBe(4);
  });

  it('answers before a silent SMTP server does', async () => {
    const { app, smtp } = await setup({ smtp: { silent: true } });
    expect((await request(app)).statusCode).toBe(200);
    expect(smtp.connections()).toBe(1);
    // Still waiting for the server.
    expect(smtp.openConnections()).toBe(1);
  });

  it('logs a failed send and drops the link', async () => {
    const lines: string[] = [];
    const { app, db, smtp } = await setup({
      smtp: { replies: { rcpt: `550 5.7.1 <${EMAIL}> rejected` } },
      logStream: { write: (line) => void lines.push(line) },
    });
    expect((await request(app)).statusCode).toBe(200);
    const failure = await vi.waitFor(() => {
      const line = lines.find((text) => text.includes('Password reset email could not be sent'));
      if (!line) throw new Error('Not logged yet');
      return line;
    });
    expect(JSON.parse(failure)).toMatchObject({ level: 50, reason: 'SMTP 550 5.7.1' });
    expect(lines.join('')).not.toContain(EMAIL);
    expect(lines.join('')).not.toContain('token=');
    expect(rows(db)).toEqual([]);
    expect(smtp.mails).toEqual([]);
  });

  it('sends nothing to a disabled account', async () => {
    const { app, db, smtp, cookie } = await setup();
    const { response } = await signUp(app, 'bob@example.com', 'Bob');
    const { id } = (response.json() as { user: { id: string } }).user;
    await setDisabled(app, cookie, id, 'disable');

    expect((await request(app, 'bob@example.com')).statusCode).toBe(200);
    expect(rows(db)).toEqual([]);
    expect(smtp.connections()).toBe(0);
  });

  it('sends nothing to an account that only signs in with OIDC', async () => {
    const { app, db, idp, smtp } = await setup({ env: OIDC_ENV });
    await untilOidc(app);
    expect(await new CookieJar().login(app, idp)).toBe(`${TEST_BASE_URL}/`);
    const before = rows(db);

    expect((await request(app, 'grace@example.com')).statusCode).toBe(200);
    expect(rows(db)).toEqual(before);
    expect(smtp.connections()).toBe(0);
  });

  it('disabling the account drops its links', async () => {
    const { app, db, cookie, mails } = await setup();
    const { response } = await signUp(app, 'bob@example.com', 'Bob');
    const { id } = (response.json() as { user: { id: string } }).user;
    await Promise.all([request(app), request(app, 'bob@example.com')]);
    const sent = await mails(2);
    const tokenFor = (email: string) => tokenOf(sent.find(({ to }) => to[0] === email));

    await setDisabled(app, cookie, id, 'disable');
    // The one of the other account stays.
    expect(rows(db)).toHaveLength(1);
    expectInvalidToken(await reset(app, tokenFor('bob@example.com')));
    await setDisabled(app, cookie, id, 'enable');
    expectInvalidToken(await reset(app, tokenFor('bob@example.com')));
    const old = await post(app, '/sign-in/email', { email: 'bob@example.com', password: PASSWORD });
    expect(old.statusCode).toBe(200);
    expect((await reset(app, tokenFor(EMAIL))).statusCode).toBe(200);
  });

  it('sends up to 3 live links', async () => {
    const { app, db, smtp, mails } = await setup();
    await Promise.all([request(app), request(app), request(app)]);
    const tokens = (await mails(3)).map((mail) => tokenOf(mail));
    const live = rows(db);
    expect(live).toHaveLength(3);

    expect((await request(app)).statusCode).toBe(200);
    expect(smtp.connections()).toBe(3);
    expect(rows(db)).toEqual(live);

    // One expires, so there is room for another; the other two are still there.
    const [first] = live;
    if (!first) throw new Error('No link');
    const expired = { expiresAt: new Date(Date.now() - 1000) };
    db.update(verification).set(expired).where(eq(verification.id, first.id)).run();
    expect((await request(app)).statusCode).toBe(200);
    tokens.push(tokenOf((await mails(4)).at(-1)));
    expect((await request(app)).statusCode).toBe(200);
    expect(smtp.connections()).toBe(4);

    const valid = tokens.filter((token) => {
      const identifier = createHash('sha256').update(`reset-password:${token}`).digest('base64url');
      return identifier !== first.identifier;
    });
    expect(valid).toHaveLength(3);
    // The oldest of the ones that are left works.
    expect((await reset(app, valid[0] ?? '')).statusCode).toBe(200);
  });

  it('closes every session and the other links, and keeps the API tokens', async () => {
    const { app, db, cookie, userId, mails } = await setup();
    const phone = await signIn(app, PASSWORD, { origin: APP_ORIGIN });
    const appToken = String(phone.headers['set-auth-token']);
    const bob = await signUp(app, 'bob@example.com', 'Bob');
    const created = await app.inject({
      method: 'POST',
      url: '/api/me/api-tokens',
      headers: { cookie },
      payload: { name: 'Home Assistant' },
    });
    expect(created.statusCode).toBe(201);
    const { token: apiToken } = created.json() as ApiTokenSecret;
    const mine: Record<string, string>[] = [{ cookie }, { authorization: `Bearer ${appToken}` }];
    for (const headers of mine) expect((await me(app, headers)).statusCode).toBe(200);

    await Promise.all([request(app), request(app)]);
    const [first = '', second = ''] = (await mails(2)).map((mail) => tokenOf(mail));
    const done = await reset(app, first);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toEqual({ status: true });
    expect(done.headers['set-cookie']).toBeUndefined();
    expect(done.headers['set-auth-token']).toBeUndefined();

    expect(db.select().from(session).where(eq(session.userId, userId)).all()).toEqual([]);
    for (const headers of mine) expect((await me(app, headers)).statusCode).toBe(401);
    expect((await me(app, { cookie: bob.cookie })).statusCode).toBe(200);
    expectInvalidToken(await reset(app, second, 'another-horse-battery'));
    expect((await signIn(app, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await me(app, { authorization: `Bearer ${apiToken}` })).statusCode).toBe(200);
  });

  it('rejects an API token', async () => {
    const { app, db, cookie, smtp, askLink } = await setup();
    const created = await app.inject({
      method: 'POST',
      url: '/api/me/api-tokens',
      headers: { cookie },
      payload: { name: 'Home Assistant' },
    });
    const { token: apiToken } = created.json() as ApiTokenSecret;
    const authorization = `Bearer ${apiToken}`;
    const token = await askLink();
    const requested = await post(app, '/request-password-reset', { email: EMAIL }, { authorization });
    const done = await post(app, '/reset-password', { token, newPassword: NEW_PASSWORD }, { authorization });
    expect([requested.statusCode, done.statusCode]).toEqual([403, 403]);
    expect(rows(db)).toHaveLength(1);
    expect(smtp.connections()).toBe(1);
    expect((await signIn(app, PASSWORD)).statusCode).toBe(200);
  });

  it('limits both routes per IP in production', async () => {
    const smtp = await startSmtpServer();
    const { app } = await createTestApp({
      ...smtp.env,
      NODE_ENV: 'production',
      AUTH_SECRET: 'x'.repeat(32),
      LOG_LEVEL: 'silent',
    });
    // The counters are of the process: these addresses are only used here.
    const send = (ip: string, path: string, payload: object) =>
      post(app, path, payload, { 'x-forwarded-for': ip });
    const ask = (ip: string) => send(ip, '/request-password-reset', { email: 'nobody@example.com' });
    const use = (ip: string) =>
      send(ip, '/reset-password', { token: 'x'.repeat(24), newPassword: NEW_PASSWORD });
    const statuses = async (total: number, run: () => ReturnType<typeof ask>) => {
      const responses = await Promise.all(Array.from({ length: total }, run));
      return responses.map(({ statusCode }) => statusCode).sort();
    };

    expect(await statuses(3, () => ask('203.0.113.71'))).toEqual([200, 200, 200]);
    expect((await ask('203.0.113.71')).statusCode).toBe(429);
    expect((await ask('203.0.113.72')).statusCode).toBe(200);

    expect(await statuses(10, () => use('203.0.113.71'))).toEqual(Array.from({ length: 10 }, () => 400));
    expect((await use('203.0.113.71')).statusCode).toBe(429);
    expect((await use('203.0.113.72')).statusCode).toBe(400);
  });
});

/** Until the provider has been discovered. */
const untilOidc = (app: TestApp) =>
  vi.waitFor(async () => {
    const response = await app.inject('/api/public/auth-config');
    expect(response.json().oidc).not.toBeNull();
  });

async function setDisabled(app: TestApp, cookie: string, id: string, action: 'disable' | 'enable') {
  const response = await app.inject({
    method: 'POST',
    url: `/api/admin/users/${id}/${action}`,
    headers: { cookie },
  });
  expect(response.statusCode).toBeLessThan(300);
}
