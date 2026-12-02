import { AsyncLocalStorage, createHook } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay, setImmediate as nextLoop } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../src/db/schema';
import { createTurn, type OidcTurn } from '../src/oidc/turn';
import { signUp, TEST_BASE_URL } from './helpers';
import {
  CookieJar,
  codeOf,
  createOidcApp,
  errorUrl,
  exchange,
  type FakeIdp,
  LINKED_URL,
  linkErrorUrl,
  SUCCESS_URL,
  type TestApp,
  type TestDb,
} from './oidc-provider';

// Every turn of the app is observed, with nothing for the tests in the code of production.
vi.mock('../src/oidc/turn', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/oidc/turn')>();
  return { ...original, createTurn: (undo: (id: string) => void) => observe(original.createTurn(undo)) };
});

/** What a request did while it had the turn. */
interface Observed {
  holding: boolean;
  /** Operations of WebCrypto under way: from their creation until their callback is about to run. */
  hmacPending: Set<number>;
  hmacTotal: number;
  /** Waits for something that is not one of those operations. */
  otherWaits: number;
  unexpectedResources: string[];
  fetches: number;
}

const HMAC_RESOURCES = ['SIGNREQUEST', 'VERIFYREQUEST'];
const ALLOWED_RESOURCES = ['PROMISE', 'Microtask', 'TickObject', 'RANDOMBYTESREQUEST', ...HMAC_RESOURCES];

const context = new AsyncLocalStorage<Observed>();
/** The requests that took the turn, and the one that has it. */
const observed: Observed[] = [];
let current: Observed | undefined;

const hook = createHook({
  init(id, type) {
    const request = context.getStore();
    if (!request?.holding) return;
    if (!ALLOWED_RESOURCES.includes(type)) request.unexpectedResources.push(type);
    if (!HMAC_RESOURCES.includes(type)) return;
    request.hmacPending.add(id);
    request.hmacTotal++;
  },
  before(id) {
    current?.hmacPending.delete(id);
  },
});

/**
 * Each turn of the event loop, outside the context of the request: if it gets here while the request has
 * the turn and no HMAC is under way, the request is waiting for something else.
 */
function watch(request: Observed) {
  setImmediate(() => {
    if (!request.holding) return;
    if (request.hmacPending.size === 0) request.otherWaits++;
    watch(request);
  });
}

/** Calls to `run`: one per request that the bridge puts in the queue. */
let runs = 0;

function observe(turn: OidcTurn): OidcTurn {
  return {
    ...turn,
    async run(fn) {
      runs++;
      const request: Observed = {
        holding: false,
        hmacPending: new Set(),
        hmacTotal: 0,
        otherWaits: 0,
        unexpectedResources: [],
        fetches: 0,
      };
      try {
        return await context.run(request, () => turn.run(fn));
      } finally {
        request.holding = false;
        if (current === request) current = undefined;
      }
    },
    async take() {
      await turn.take();
      const request = context.getStore();
      if (!request || request.holding) return;
      request.holding = true;
      current = request;
      observed.push(request);
      context.exit(() => watch(request));
    },
  };
}

/** The provider's `fetch`, counting what is asked while somebody has the turn. */
function countFetches(fetch: typeof globalThis.fetch): typeof globalThis.fetch {
  return (input, init) => {
    if (current) current.fetches++;
    return fetch(input, init);
  };
}

/** What broke the rule, from the three points of view. */
const warnings = ({ otherWaits, hmacPending, unexpectedResources, fetches }: Observed) => ({
  otherWaits: otherWaits > 0,
  hmacLeft: hmacPending.size,
  unexpectedResources,
  fetches,
});
const NONE = { otherWaits: false, hmacLeft: 0, unexpectedResources: [], fetches: 0 };

beforeAll(() => {
  hook.enable();
});
afterAll(() => {
  hook.disable();
});
beforeEach(() => {
  observed.length = 0;
  runs = 0;
});

const EMAIL = 'grace@example.com';

/** Imported before the probe watches anything. */
const hmacKey = await crypto.subtle.importKey(
  'raw',
  new Uint8Array(32),
  { name: 'HMAC', hash: 'SHA-256' },
  false,
  ['sign'],
);

async function addLocalUser(app: TestApp, db: TestDb, email = EMAIL, emailVerified = true) {
  await signUp(app, email);
  db.update(schema.user).set({ emailVerified }).where(eq(schema.user.email, email)).run();
}

interface Scenario {
  app: TestApp;
  db: TestDb;
  idp: FakeIdp;
  jar: CookieJar;
}
interface Case {
  name: string;
  env?: Record<string, string>;
  prepare?: (scenario: Scenario) => Promise<unknown>;
  /** The whole flow, from its start to the page where it ends; a web login by default. */
  run?: (scenario: Scenario) => Promise<string>;
  page: string | RegExp;
  /** Proves that the login went through the expected branch. */
  hmac: number;
}

const PASSWORD = 'correct-horse-battery';
const APP_PAGE = /^http:\/\/localhost:3000\/app-login#code=[\w-]{43}$/;

/** A session cookie of a password login of `email` in `jar`. */
async function signIn({ app, jar }: Scenario, email = EMAIL, rememberMe = true) {
  const { cookies } = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: { origin: TEST_BASE_URL },
    payload: { email, password: PASSWORD, rememberMe },
  });
  for (const { name, value } of cookies) jar.cookies.set(name, encodeURIComponent(value));
  expect(jar.name('session_token')).toBeDefined();
}

/** A `dont_remember` cookie that looks signed (44 characters of base64), so it has to be verified. */
function forgeDontRemember(jar: CookieJar) {
  const signature = Buffer.alloc(32, 1).toString('base64');
  expect(signature).toMatch(/^.{43}=$/);
  jar.cookies.set('better-auth.dont_remember', encodeURIComponent(`true.${signature}`));
}

/** The session of the browser is a day and a minute old: reading it renews it. */
const ageSessions = (db: TestDb) =>
  db
    .update(schema.session)
    .set({ expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000 - 60_000) })
    .run();

/** A local user signed in with its password in the browser, which links its account. */
async function linkReady(scenario: Scenario, rememberMe = true) {
  await addLocalUser(scenario.app, scenario.db);
  await signIn(scenario, EMAIL, rememberMe);
}

const link = ({ app, idp, jar }: Scenario) => jar.link(app, idp);
const loginApp = ({ app, idp, jar }: Scenario) =>
  jar.loginApp(app, idp, createHash('sha256').update('v'.repeat(43)).digest('base64url'));

/** Starts the link, runs `change` and ends it. */
const linkAfter =
  (change: (scenario: Scenario) => Promise<unknown> | unknown) => async (scenario: Scenario) => {
    const callback = scenario.idp.authorize(await scenario.jar.startLink(scenario.app));
    await change(scenario);
    return scenario.jar.land(scenario.app, callback);
  };

const CLASH = `CREATE TRIGGER clash BEFORE INSERT ON account WHEN NEW.provider_id = 'oidc' BEGIN
  INSERT INTO account (id, provider_id, account_id, user_id, created_at, updated_at)
  SELECT 'clash', NEW.provider_id, NEW.account_id, id, 1, 1 FROM user
  WHERE email = 'owner@example.com'; END`;

const cases: Case[] = [
  { name: 'sign-up', page: SUCCESS_URL, hmac: 1 },
  {
    name: 'login',
    prepare: ({ app, idp }) => new CookieJar().login(app, idp),
    page: SUCCESS_URL,
    hmac: 1,
  },
  {
    name: 'login that verifies the email',
    prepare: async ({ app, db, idp }) => {
      await new CookieJar().login(app, idp);
      db.update(schema.user).set({ emailVerified: false }).run();
    },
    page: SUCCESS_URL,
    hmac: 1,
  },
  { name: 'link by email', prepare: ({ app, db }) => addLocalUser(app, db), page: SUCCESS_URL, hmac: 1 },
  {
    name: 'account_not_linked',
    prepare: ({ app, db }) => addLocalUser(app, db, EMAIL, false),
    page: errorUrl('account_not_linked'),
    hmac: 0,
  },
  {
    name: 'account_disabled',
    prepare: async ({ app, db }) => {
      await addLocalUser(app, db);
      db.update(schema.user).set({ disabledAt: new Date() }).run();
    },
    page: errorUrl('account_disabled'),
    hmac: 0,
  },
  {
    name: 'signup_disabled',
    env: { DISABLE_SIGNUP: 'true' },
    prepare: ({ app, db }) => addLocalUser(app, db, 'other@example.com'),
    page: errorUrl('signup_disabled'),
    hmac: 0,
  },
  {
    name: 'clash with the unique index',
    prepare: async ({ app, db }) => {
      await addLocalUser(app, db, 'owner@example.com');
      db.run(
        sql.raw(`CREATE TRIGGER clash BEFORE INSERT ON account BEGIN
          INSERT INTO account (id, provider_id, account_id, user_id, created_at, updated_at)
          SELECT 'clash', NEW.provider_id, NEW.account_id, id, 1, 1 FROM user
          WHERE email = 'owner@example.com'; END`),
      );
    },
    page: errorUrl('provider_error'),
    hmac: 0,
  },
  {
    name: 'valid dont_remember cookie',
    prepare: async ({ app, db, jar }) => {
      await addLocalUser(app, db);
      const { cookies } = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: { origin: TEST_BASE_URL },
        payload: { email: EMAIL, password: 'correct-horse-battery', rememberMe: false },
      });
      for (const { name, value } of cookies) jar.cookies.set(name, encodeURIComponent(value));
      expect(jar.name('dont_remember')).toBeDefined();
    },
    page: SUCCESS_URL,
    hmac: 3,
  },
  {
    name: 'forged dont_remember cookie',
    prepare: async ({ jar }) => {
      // It looks like a signature: 44 characters of base64, so it has to be verified.
      const signature = Buffer.alloc(32, 1).toString('base64');
      expect(signature).toMatch(/^.{43}=$/);
      jar.cookies.set('better-auth.dont_remember', encodeURIComponent(`true.${signature}`));
    },
    page: SUCCESS_URL,
    hmac: 2,
  },
  { name: 'link', prepare: (scenario) => linkReady(scenario), run: link, page: LINKED_URL, hmac: 1 },
  {
    name: 'link with a valid dont_remember cookie',
    prepare: async (scenario) => {
      await linkReady(scenario, false);
      expect(scenario.jar.name('dont_remember')).toBeDefined();
    },
    run: link,
    page: LINKED_URL,
    hmac: 2,
  },
  {
    name: 'link with a forged dont_remember cookie',
    prepare: async (scenario) => {
      await linkReady(scenario);
      forgeDontRemember(scenario.jar);
    },
    run: link,
    page: LINKED_URL,
    hmac: 2,
  },
  {
    name: 'link with a session to renew',
    prepare: (scenario) => linkReady(scenario),
    run: linkAfter(({ db }) => ageSessions(db)),
    page: LINKED_URL,
    hmac: 2,
  },
  {
    name: 'link with a session to renew and a forged dont_remember cookie',
    prepare: async (scenario) => {
      await linkReady(scenario);
      forgeDontRemember(scenario.jar);
    },
    run: linkAfter(({ db }) => ageSessions(db)),
    page: LINKED_URL,
    hmac: 4,
  },
  {
    name: 'link with another email',
    prepare: async (scenario) => {
      await linkReady(scenario);
      scenario.idp.claims.email = 'other@example.com';
    },
    run: link,
    page: linkErrorUrl('email_mismatch'),
    hmac: 1,
  },
  {
    name: 'link with an email not verified',
    prepare: async (scenario) => {
      await linkReady(scenario);
      scenario.idp.claims.email_verified = false;
    },
    run: link,
    page: linkErrorUrl('email_not_verified'),
    hmac: 1,
  },
  {
    name: 'link of an identity of another user',
    prepare: async (scenario) => {
      scenario.idp.claims.email = 'other@example.com';
      await new CookieJar().login(scenario.app, scenario.idp);
      scenario.idp.claims.email = EMAIL;
      await linkReady(scenario);
    },
    run: link,
    page: linkErrorUrl('already_linked'),
    hmac: 1,
  },
  {
    name: 'link with the session of another user',
    prepare: async (scenario) => {
      await linkReady(scenario);
      await addLocalUser(scenario.app, scenario.db, 'other@example.com');
    },
    run: linkAfter((scenario) => signIn(scenario, 'other@example.com')),
    page: linkErrorUrl('flow_expired'),
    hmac: 1,
  },
  {
    name: 'link with a deleted session',
    prepare: (scenario) => linkReady(scenario),
    run: linkAfter(({ db }) => db.delete(schema.session).run()),
    page: linkErrorUrl('flow_expired'),
    hmac: 1,
  },
  {
    name: 'link of a disabled user',
    prepare: (scenario) => linkReady(scenario),
    run: linkAfter(({ db }) => db.update(schema.user).set({ disabledAt: new Date() }).run()),
    page: linkErrorUrl('account_disabled'),
    hmac: 0,
  },
  {
    name: 'link that clashes with the unique index',
    prepare: async (scenario) => {
      await addLocalUser(scenario.app, scenario.db, 'owner@example.com');
      await linkReady(scenario);
      scenario.db.run(sql.raw(CLASH));
    },
    run: link,
    page: linkErrorUrl('provider_error'),
    hmac: 1,
  },
  { name: 'app', run: loginApp, page: APP_PAGE, hmac: 1 },
  {
    name: 'app with a valid dont_remember cookie',
    prepare: async (scenario) => {
      await addLocalUser(scenario.app, scenario.db);
      await signIn(scenario, EMAIL, false);
      expect(scenario.jar.name('dont_remember')).toBeDefined();
    },
    run: loginApp,
    page: APP_PAGE,
    hmac: 3,
  },
];

describe('waits for nothing outside the process while it has the turn', () => {
  it.each(cases)(
    '$name',
    async ({ env, prepare, run = ({ app, idp, jar }) => jar.login(app, idp), page, hmac }) => {
      const { app, db, idp } = await createOidcApp(env, {
        prepare: (idp) => {
          idp.fetch = countFetches(idp.fetch);
        },
      });
      const jar = new CookieJar();
      await prepare?.({ app, db, idp, jar });
      observed.length = 0;
      expect(await run({ app, db, idp, jar })).toMatch(page);

      expect(observed.map(warnings)).toEqual([NONE]);
      expect(observed.map(({ hmacTotal }) => hmacTotal)).toEqual([hmac]);
    },
  );
});

describe('detects an external wait', () => {
  const answer = countFetches(async () => Response.json({}));

  it.each<[string, () => Promise<unknown>, Partial<typeof NONE>]>([
    ['a timer', () => delay(1), { unexpectedResources: expect.arrayContaining(['Timeout']) }],
    [
      'a file',
      () => readFile(fileURLToPath(import.meta.url)),
      { unexpectedResources: expect.arrayContaining(['FSREQPROMISE']) },
    ],
    [
      'a fetch',
      () => fetch('data:,hello'),
      { unexpectedResources: expect.arrayContaining([expect.any(String)]) },
    ],
    ['a fetch that answers at once', () => answer('https://id.example.com'), { fetches: 1 }],
    [
      'an HMAC still under way',
      async () => {
        // Not awaited: `run` ends before its callback.
        void crypto.subtle.sign('HMAC', hmacKey, new Uint8Array(1));
      },
      { hmacLeft: 1 },
    ],
  ])('%s', async (_name, wait, expected) => {
    const turn = createTurn(() => {});
    await turn.run(async () => {
      await turn.take();
      await wait();
    });
    expect(observed.map(warnings)).toMatchObject([expected]);
  });

  it("somebody else's event", async () => {
    const events = new EventEmitter();
    const turn = createTurn(() => {});
    const request = turn.run(async () => {
      await turn.take();
      await once(events, 'done');
    });
    // The probe is queued after the first of these, so it runs before the second.
    for (let i = 0; i < 2; i++) await nextLoop();
    events.emit('done');
    await request;
    expect(observed.map(warnings)).toEqual([{ ...NONE, otherWaits: true }]);
  });

  it('nothing when there is none', async () => {
    const turn = createTurn(() => {});
    await turn.run(async () => {
      await turn.take();
      await Promise.resolve();
    });
    expect(observed.map(warnings)).toEqual([NONE]);
  });
});

describe('the queue', () => {
  it('takes the turn only in the callback', async () => {
    const { app, db, idp } = await createOidcApp();
    // A web login.
    expect(await new CookieJar().login(app, idp)).toBe(SUCCESS_URL);
    expect(runs).toBe(1);

    // A link, from its start in Settings to `complete`.
    const jar = new CookieJar();
    const local = 'ada@example.com';
    await addLocalUser(app, db, local);
    await signIn({ app, db, idp, jar }, local);
    idp.claims = { sub: 'subject-2', email: local, email_verified: true };
    runs = 0;
    expect(await jar.link(app, idp)).toBe(LINKED_URL);
    expect(runs).toBe(1);

    // The flow of the app and its exchange.
    runs = 0;
    const verifier = 'v'.repeat(43);
    const page = await new CookieJar().loginApp(
      app,
      idp,
      createHash('sha256').update(verifier).digest('base64url'),
    );
    expect((await exchange(app, { code: codeOf(page), codeVerifier: verifier })).statusCode).toBe(200);
    expect(runs).toBe(1);
  });
});
