import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import * as schema from '../src/db/schema';
import type { LogStream } from '../src/lib/logging';
import { createTestApp, TEST_BASE_URL } from './helpers';

export type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];
export type TestDb = Awaited<ReturnType<typeof createTestApp>>['db'];

export const CLIENT_ID = 'ikrive client:1';
export const CLIENT_SECRET = 'fake+client/secret with:symbols-0123456789';
export const ISSUER = 'https://id.example.com/app';
export const PROVIDER_NAME = 'Fake IdP';

export const OIDC_ENV = {
  OIDC_ISSUER_URL: ISSUER,
  OIDC_CLIENT_ID: CLIENT_ID,
  OIDC_CLIENT_SECRET: CLIENT_SECRET,
  OIDC_PROVIDER_NAME: PROVIDER_NAME,
};

const REDIRECT_URI = `${TEST_BASE_URL}/api/auth/callback/oidc`;

export type Endpoint = 'discovery' | 'jwks' | 'token' | 'userinfo';

interface PendingCode {
  redirectUri: string;
  challenge: string;
  nonce: string | null;
}

const rsa = await generateKeyPair('RS256');
const ec = await generateKeyPair('ES256');
const JWKS = {
  keys: [
    { ...(await exportJWK(rsa.publicKey)), kid: 'rsa', alg: 'RS256', use: 'sig' },
    { ...(await exportJWK(ec.publicKey)), kid: 'ec', alg: 'ES256', use: 'sig' },
  ],
};

/** Signs with the provider's own keys. */
export const signRs256 = (claims: JWTPayload) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'rsa' }).sign(rsa.privateKey);
export const signEs256 = (claims: JWTPayload) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'ES256', kid: 'ec' }).sign(ec.privateKey);

const nowSeconds = () => Math.floor(Date.now() / 1000);

/**
 * OpenID provider in memory, used through its `fetch` (no port). Its fields can be changed at any
 * moment to make it misbehave. A URL it does not serve throws, so nothing reaches the network.
 */
export function createFakeIdp(issuer = ISSUER) {
  const base = issuer.replace(/\/$/, '');
  const codes = new Map<string, PendingCode>();
  const endpoints: Record<Endpoint, string> = {
    discovery: `${base}/.well-known/openid-configuration`,
    jwks: `${base}/jwks`,
    token: `${base}/token`,
    userinfo: `${base}/userinfo`,
  };

  const idp = {
    issuer,
    /** Discovery document; a test can replace or remove any field. */
    metadata: {
      issuer,
      authorization_endpoint: `${base}/authorize?tenant=1`,
      token_endpoint: endpoints.token,
      jwks_uri: endpoints.jwks,
      userinfo_endpoint: endpoints.userinfo,
      id_token_signing_alg_values_supported: ['RS256'],
    } as Record<string, unknown>,
    /** Profile claims of the id_token. */
    claims: {
      sub: 'subject-1',
      email: 'grace@example.com',
      email_verified: true,
      name: 'Grace Hopper',
    } as Record<string, unknown>,
    /** Response of userinfo. */
    userinfo: { sub: 'subject-1' } as Record<string, unknown>,
    /** Last touch to every claim before signing the id_token. */
    mapIdToken: (claims: JWTPayload): JWTPayload => claims,
    sign: signRs256 as (claims: JWTPayload) => string | Promise<string>,
    omitIdToken: false,
    /** Endpoints that never answer (until the request is aborted). */
    hanging: new Set<Endpoint>(),
    /** Endpoints that answer with this status. */
    failing: new Map<Endpoint, number>(),
    /** Endpoints that answer with a redirect, obeyed as `fetch` does with each `redirect` mode. */
    redirecting: new Set<Endpoint>(),
    /** Endpoints whose redirect was followed: the target got the request and answered as usual. */
    followed: [] as Endpoint[],
    requests: [] as { endpoint: Endpoint; headers: Headers; body: URLSearchParams }[],
    /** Every token and code issued, to look for them where they must not be. */
    issued: [] as string[],

    idTokenClaims: (nonce: string | null): JWTPayload => ({
      iss: idp.issuer,
      aud: CLIENT_ID,
      iat: nowSeconds(),
      exp: nowSeconds() + 300,
      ...(nonce ? { nonce } : {}),
      ...idp.claims,
    }),

    /** What the user would do at the provider: from the authorization URL to the callback URL. */
    authorize(location: string): string {
      const url = new URL(location);
      const param = (name: string) => url.searchParams.get(name);
      if (`${url.origin}${url.pathname}` !== `${base}/authorize`)
        throw new Error(`Not authorize: ${location}`);
      if (param('client_id') !== CLIENT_ID) throw new Error('Unexpected client_id');
      const code = `code-${randomUUID()}`;
      idp.issued.push(code);
      codes.set(code, {
        redirectUri: param('redirect_uri') ?? '',
        challenge: param('code_challenge') ?? '',
        nonce: param('nonce'),
      });
      const query = new URLSearchParams({ code, state: param('state') ?? '', iss: idp.issuer });
      return `${REDIRECT_URI}?${query}`;
    },

    fetch: (async (input, init = {}) => {
      const url = input instanceof Request ? input.url : String(input);
      const endpoint = (Object.keys(endpoints) as Endpoint[]).find((name) => endpoints[name] === url);
      if (!endpoint) throw new Error(`Unexpected request to ${url}`);
      const headers = new Headers(init.headers);
      const body = new URLSearchParams(init.body instanceof URLSearchParams ? init.body : '');
      idp.requests.push({ endpoint, headers, body });

      if (idp.hanging.has(endpoint)) {
        return new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        });
      }
      if (idp.redirecting.has(endpoint)) {
        if (init.redirect === 'error') throw new TypeError('fetch failed');
        if (init.redirect === 'manual') return new Response(null, { status: 307 });
        idp.followed.push(endpoint);
      }
      const status = idp.failing.get(endpoint);
      if (status) return Response.json({ error: 'server_error' }, { status });
      if (endpoint === 'discovery') return Response.json(idp.metadata);
      if (endpoint === 'jwks') return Response.json(JWKS);
      if (endpoint === 'userinfo') return Response.json(idp.userinfo);
      return token(headers, body);
    }) as typeof globalThis.fetch,
  };

  async function token(headers: Headers, body: URLSearchParams): Promise<Response> {
    const pending = codes.get(body.get('code') ?? '');
    codes.delete(body.get('code') ?? '');
    const challenge = createHash('sha256')
      .update(body.get('code_verifier') ?? '')
      .digest('base64url');
    const valid =
      pending &&
      authenticated(headers, body) &&
      body.get('grant_type') === 'authorization_code' &&
      pending.redirectUri === REDIRECT_URI &&
      body.get('redirect_uri') === REDIRECT_URI &&
      pending.challenge === challenge;
    if (!valid) return Response.json({ error: 'invalid_grant' }, { status: 400 });

    const accessToken = `access-${randomUUID()}`;
    const refreshToken = `refresh-${randomUUID()}`;
    const idToken = await idp.sign(idp.mapIdToken(idp.idTokenClaims(pending.nonce)));
    idp.issued.push(accessToken, refreshToken, idToken);
    return Response.json({
      token_type: 'Bearer',
      expires_in: 300,
      access_token: accessToken,
      refresh_token: refreshToken,
      ...(idp.omitIdToken ? {} : { id_token: idToken }),
    });
  }

  function authenticated(headers: Headers, body: URLSearchParams): boolean {
    const [scheme, credentials] = (headers.get('authorization') ?? '').split(' ');
    if (scheme !== 'Basic') {
      return body.get('client_id') === CLIENT_ID && body.get('client_secret') === CLIENT_SECRET;
    }
    const pair = new URLSearchParams(
      Buffer.from(credentials ?? '', 'base64')
        .toString()
        .replace(':', '='),
    );
    return pair.get(CLIENT_ID) === CLIENT_SECRET;
  }

  return idp;
}

export type FakeIdp = ReturnType<typeof createFakeIdp>;

/** A browser: keeps the cookies and follows the redirects through `app.inject`. */
export class CookieJar {
  readonly cookies = new Map<string, string>();

  constructor(readonly remoteAddress = '127.0.0.1') {}

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  /** Raw name of a cookie, found by the end of its name (`state`, `oidc_flow`, `session_token`). */
  name(suffix: string): string | undefined {
    return [...this.cookies.keys()].find((name) => name.endsWith(`.${suffix}`));
  }

  /** Keeps the cookies that a response sets and forgets the ones it expires. */
  private store(response: Awaited<ReturnType<TestApp['inject']>>) {
    for (const line of [response.headers['set-cookie'] ?? []].flat()) {
      const [pair = '', ...attributes] = line.split(';');
      const index = pair.indexOf('=');
      const expired = attributes.some((attribute) => attribute.trim().toLowerCase() === 'max-age=0');
      if (expired) this.cookies.delete(pair.slice(0, index));
      else this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  }

  async get(app: TestApp, url: string) {
    const { pathname, search } = new URL(url, TEST_BASE_URL);
    const response = await app.inject({
      method: 'GET',
      url: `${pathname}${search}`,
      headers: { cookie: this.header() },
      remoteAddress: this.remoteAddress,
    });
    return this.store(response);
  }

  /** A `fetch` of the web: same origin, with the cookies. */
  async post(app: TestApp, url: string, { headers = {}, payload }: PostOptions = {}) {
    const response = await app.inject({
      method: 'POST',
      url,
      headers: { origin: TEST_BASE_URL, cookie: this.header(), ...headers },
      ...(payload === undefined ? {} : { payload }),
      remoteAddress: this.remoteAddress,
    });
    return this.store(response);
  }

  /** Signs in with the password and keeps the session cookies. */
  async signIn(app: TestApp, email: string, password = 'correct-horse-battery', rememberMe = true) {
    const response = await this.post(app, '/api/auth/sign-in/email', {
      payload: { email, password, rememberMe },
    });
    if (response.statusCode !== 200) throw new Error(`Sign-in answered ${response.statusCode}`);
    return response;
  }

  /** Follows the redirects inside the API and returns the first location out of it (a page). */
  async land(app: TestApp, url: string): Promise<string> {
    let next = url;
    for (let hops = 0; hops < 5; hops++) {
      const response = await this.get(app, next);
      if (response.statusCode !== 302)
        throw new Error(`Expected 302, got ${response.statusCode}: ${response.body}`);
      next = String(response.headers.location);
      if (!new URL(next, TEST_BASE_URL).pathname.startsWith('/api/')) return next;
    }
    throw new Error('Too many redirects');
  }

  /** Starts the flow: returns the authorization URL. */
  async start(app: TestApp): Promise<string> {
    const response = await this.get(app, '/api/auth/oidc/login');
    if (response.statusCode !== 302) throw new Error(`Login answered ${response.statusCode}`);
    return String(response.headers.location);
  }

  /** The whole flow; returns the page where the browser ends. */
  async login(app: TestApp, idp: FakeIdp): Promise<string> {
    return this.land(app, idp.authorize(await this.start(app)));
  }

  /** Starts the link from Settings with the session of this browser: returns the authorization URL. */
  async startLink(app: TestApp): Promise<string> {
    const response = await this.post(app, '/api/auth/oidc/link');
    if (response.statusCode !== 200)
      throw new Error(`Link answered ${response.statusCode}: ${response.body}`);
    return (response.json() as { url: string }).url;
  }

  /** The whole link; returns the page where the browser ends. */
  async link(app: TestApp, idp: FakeIdp): Promise<string> {
    return this.land(app, idp.authorize(await this.startLink(app)));
  }

  /** Starts the login of the app with its challenge: returns the authorization URL. */
  async startApp(app: TestApp, challenge: string): Promise<string> {
    const response = await this.get(app, `/api/auth/oidc/login?client=app&code_challenge=${challenge}`);
    if (response.statusCode !== 302) throw new Error(`Login answered ${response.statusCode}`);
    return String(response.headers.location);
  }

  /** The whole login of the app in the browser; returns the page where it ends. */
  async loginApp(app: TestApp, idp: FakeIdp, challenge: string): Promise<string> {
    return this.land(app, idp.authorize(await this.startApp(app, challenge)));
  }
}

interface PostOptions {
  headers?: Record<string, string>;
  payload?: string | object;
}

/** Verifier and challenge (S256) of the app. */
export function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

/** Code of an `/app-login#code=<code>` page. */
export const codeOf = (page: string) => new URL(page).hash.match(/^#code=(.+)$/)?.[1] ?? '';

/** The app exchanges its code: no cookie, its own origin. */
export const exchange = (
  app: TestApp,
  payload: string | object,
  headers: Record<string, string> = { origin: APP_ORIGIN },
) => app.inject({ method: 'POST', url: '/api/auth/oidc/exchange', headers, payload });

/** Origin of the app (`TRUSTED_ORIGINS` of the tests). */
export const APP_ORIGIN = 'https://localhost';

/** An app with OIDC against a new fake provider, which `prepare` can change before the app starts. */
export async function createOidcApp(
  env: Record<string, string> = {},
  { prepare, logStream }: { prepare?: (idp: FakeIdp) => unknown; logStream?: LogStream } = {},
) {
  const idp = createFakeIdp();
  prepare?.(idp);
  const testApp = await createTestApp({ ...OIDC_ENV, ...env }, { fetch: idp.fetch, logStream });
  return { ...testApp, idp };
}

/** Rows of the tables a login writes, to check that a rejected one changes nothing. */
export const authRows = (db: TestDb) => ({
  users: db.select().from(schema.user).all(),
  accounts: db.select().from(schema.account).all(),
  sessions: db.select().from(schema.session).all(),
});

export const SUCCESS_URL = `${TEST_BASE_URL}/`;
export const errorUrl = (code: string) => `${TEST_BASE_URL}/login?oidc_error=${code}`;
export const LINKED_URL = `${TEST_BASE_URL}/settings?oidc=linked`;
export const linkErrorUrl = (code: string) => `${TEST_BASE_URL}/settings?oidc_error=${code}`;
export const appErrorUrl = (code: string) => `${TEST_BASE_URL}/app-login#error=${code}`;
