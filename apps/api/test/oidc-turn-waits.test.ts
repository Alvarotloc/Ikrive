import { AsyncLocalStorage, createHook } from 'node:async_hooks';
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
  createOidcApp,
  errorUrl,
  type FakeIdp,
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

function observe(turn: OidcTurn): OidcTurn {
  return {
    ...turn,
    async run(fn) {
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
});

const EMAIL = 'grace@example.com';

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
  page: string;
  /** Proves that the login went through the expected branch. */
  hmac: number;
}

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
];

describe('waits for nothing outside the process while it has the turn', () => {
  it.each(cases)('$name', async ({ env, prepare, page, hmac }) => {
    const { app, db, idp } = await createOidcApp(env, {
      prepare: (idp) => {
        idp.fetch = countFetches(idp.fetch);
      },
    });
    const jar = new CookieJar();
    await prepare?.({ app, db, idp, jar });
    observed.length = 0;
    expect(await jar.login(app, idp)).toBe(page);

    expect(observed.map(warnings)).toEqual([NONE]);
    expect(observed.map(({ hmacTotal }) => hmacTotal)).toEqual([hmac]);
  });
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
