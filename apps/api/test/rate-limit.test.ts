import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestApp, listenRaw, signUp, TEST_BASE_URL } from './helpers';
import { createFakeIdp, createOidcApp, errorUrl, OIDC_ENV, type TestApp } from './oidc-provider';

const MAX = 300;

/** Creates a minimal built SPA (index.html + one asset) to serve from WEB_DIST_DIR. */
function createWebDist() {
  const dir = mkdtempSync(join(tmpdir(), 'ikrive-web-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Ikrive</title>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log("ikrive");');
  return dir;
}

describe('rate limit', () => {
  it('does not count or limit SPA static files and client-route fallback', async () => {
    const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
    const urls = ['/', '/index.html', '/assets/app.js', '/vehicles/123'];

    // Each URL on its own goes past the maximum. In parallel: one by one, the test spends its time waiting
    // for the thread pool, which does four file operations per request.
    for (const url of urls) {
      const responses = await Promise.all(
        Array.from({ length: MAX + 20 }, () => app.inject({ method: 'GET', url })),
      );
      for (const [i, response] of responses.entries()) {
        expect(response.statusCode, `${url} #${i}`).toBe(200);
        expect(response.headers['x-ratelimit-limit']).toBeUndefined();
      }
    }

    // Static traffic did not consume the API budget.
    const api = await app.inject({ method: 'GET', url: '/api/health' });
    expect(api.statusCode).toBe(200);
    expect(api.headers['x-ratelimit-remaining']).toBe(String(MAX - 1));
  });

  it('still limits /api routes and answers 429 past the maximum', async () => {
    const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });

    for (let i = 0; i < MAX; i++) {
      const response = await app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(200);
    }

    const limited = await app.inject({ method: 'GET', url: '/api/health' });
    expect(limited.statusCode).toBe(429);

    // The SPA keeps loading even when the API budget is exhausted.
    const page = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(page.statusCode).toBe(200);
  });

  /** Every way of writing the target that reaches an endpoint, with the method and the status it answers. */
  const SPELLINGS: [path: string, status: number, method?: string][] = [
    ['/api/health', 200],
    ['/api/%68ealth', 200],
    ['/api/health?x', 200],
    ['/api/health#x', 200],
    ['/%61pi/health', 200],
    ['/%61%70%69/%68ealth', 200],
    ['http://h/api/health', 200],
    ['HTTP://h/api/health', 200],
    ['https://other.example.com/api/health', 200],
    ['http://h/%61pi/health', 200],
    ['/%61pi/health', 200, 'HEAD'],
    ['/%61pi/auth/../../api/auth/get-session', 200],
    ['/%61pi/auth/..\\..\\api\\auth\\get-session', 200],
    ['/api/auth/%2e%2e/%2e%2e/api/auth/ok', 200],
    // They reach the bridge, where Better Auth finds no endpoint.
    ['/%61pi/auth/get-session', 404],
    ['/%61pi/auth/../ok', 404],
    ['http://h/%61pi/auth/x/../get-session', 404],
    ['/api/a%75th/get-session', 404],
    ['/api/calendar/x.ics', 404],
    ['/%61pi/calendar/x.ics', 404],
    ['/%61pi/me', 401],
  ];

  it('counts every spelling that reaches an endpoint', async () => {
    const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
    const { send } = await listenRaw(app);
    let remaining = MAX;
    for (const [path, status, method] of SPELLINGS) {
      const response = await send(path, { method });
      remaining--;
      expect(response.status, path).toBe(status);
      expect(response.headers['x-ratelimit-limit'], path).toBe(String(MAX));
      expect(response.headers['x-ratelimit-remaining'], path).toBe(String(remaining));
    }
    await app.close();
  });

  it('answers 429 past the maximum whatever the spelling', async () => {
    const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
    const { send } = await listenRaw(app);
    for (let i = 0; i < MAX; i++) {
      const [path, status, method] = SPELLINGS[i % SPELLINGS.length] as (typeof SPELLINGS)[number];
      expect((await send(path, { method })).status, `${path} #${i}`).toBe(status);
    }
    for (const [path, , method] of SPELLINGS) {
      const limited = await send(path, { method });
      expect(limited.status, path).toBe(429);
      expect(limited.headers['content-type'], path).toContain('application/problem+json');
      if (method !== 'HEAD') expect(JSON.parse(limited.body), path).toMatchObject({ status: 429 });
    }
    await app.close();
  });

  it.each(['the public report', 'the sale report'])(
    'applies the limit of a route whatever the spelling: %s',
    async (route) => {
      const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
      const { cookie } = await signUp(app);
      // Without a vehicle: the limit counts the same, and ten PDFs would make the test slow.
      const path =
        route === 'the public report' ? '/public/reports/unknown' : `/vehicles/${randomUUID()}/report.pdf`;
      const spellings = ['/%61pi', '/api', '/%61%70%69', 'http://h/api', 'http://h/%61pi'].map(
        (prefix) => `${prefix}${path}`,
      );
      const { send } = await listenRaw(app);
      for (let i = 0; i < 10; i++) {
        const response = await send(spellings[i % spellings.length] ?? '', { headers: { cookie } });
        expect(response.status, `#${i}`).toBe(404);
        // The route's own limit: it is the endpoint that answers, whatever the spelling.
        expect(response.headers['x-ratelimit-limit'], `#${i}`).toBe('10');
      }
      for (const spelling of spellings) {
        expect((await send(spelling, { headers: { cookie } })).status, spelling).toBe(429);
      }
      await app.close();
    },
  );

  it.each(['the public report', 'the sale report'])(
    'counts HEAD and GET in one budget on the routes with their own limit: %s',
    async (route) => {
      const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
      const { cookie } = await signUp(app);
      // Without a vehicle or a share: the GET answers 404 and counts the same, without rendering PDFs.
      const path =
        route === 'the public report' ? '/public/reports/unknown' : `/vehicles/${randomUUID()}/report.pdf`;
      const spellings = ['/api', '/%61pi'].map((prefix) => `${prefix}${path}`);
      const { send } = await listenRaw(app);
      for (let i = 0; i < 10; i++) {
        const head = await send(spellings[i % spellings.length] ?? '', {
          method: 'HEAD',
          headers: { cookie },
        });
        expect(head.status, `HEAD #${i}`).toBe(405);
        expect(head.headers.allow, `HEAD #${i}`).toBe('GET');
        expect(head.headers['content-type'], `HEAD #${i}`).toContain('application/problem+json');
        // Under the global limit, not the route's own.
        expect(head.headers['x-ratelimit-limit'], `HEAD #${i}`).toBe(String(MAX));

        const get = await send(spellings[(i + 1) % spellings.length] ?? '', { headers: { cookie } });
        expect(get.status, `GET #${i}`).toBe(404);
        expect(get.headers['x-ratelimit-limit'], `GET #${i}`).toBe('10');
        expect(get.headers['x-ratelimit-remaining'], `GET #${i}`).toBe(String(9 - i));
      }
      // The eleventh GET of the minute, whatever HEADs came before.
      expect((await send(spellings[0] ?? '', { headers: { cookie } })).status).toBe(429);
      expect((await send(spellings[1] ?? '', { method: 'HEAD', headers: { cookie } })).status).toBe(405);
      await app.close();
    },
  );

  it('keeps the SPA free whatever the spelling', async () => {
    const { app } = await createTestApp({ WEB_DIST_DIR: createWebDist() });
    const { send } = await listenRaw(app);
    for (let i = 0; i <= MAX; i++) await app.inject('/api/health');
    expect((await send('/api/health')).status).toBe(429);
    for (const path of [
      '/',
      '/assets/app.js',
      '/assets/%61pp.js',
      'http://h/',
      'http://h/assets/app.js',
      '/vehicles/1',
      'http://h/vehicles/1',
      '/%61pi/nope',
    ]) {
      const response = await send(path);
      expect(response.status, path).toBe(200);
      expect(
        Object.keys(response.headers).filter((name) => name.startsWith('x-ratelimit')),
        path,
      ).toEqual([]);
    }
    await app.close();
  });
});

describe('OIDC rate limit', () => {
  const OIDC_MAX = 20;
  /** Each endpoint with the method it is used with and what it answers here, without a flow or a session. */
  const ENDPOINTS: [url: string, method: 'GET' | 'POST', status: number][] = [
    ['/api/auth/oidc/login', 'GET', 302],
    ['/api/auth/oidc/complete', 'GET', 302],
    ['/api/auth/callback/oidc', 'GET', 302],
    ['/api/auth/oidc/link', 'POST', 401],
    ['/api/auth/oidc/exchange', 'POST', 400],
  ];
  const PRODUCTION = { NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(32), LOG_LEVEL: 'silent' };
  /** A code that does not exist: the exchange answers 400 without using anything up. */
  const EXCHANGE_BODY = JSON.stringify({ code: 'x'.repeat(43), codeVerifier: 'y'.repeat(43) });
  const bodyOf = (url: string) => (url.endsWith('/exchange') ? EXCHANGE_BODY : undefined);

  const send = (
    app: TestApp,
    [url, method]: readonly [string, string, ...unknown[]],
    remoteAddress: string,
    headers: Record<string, string> = {},
  ) => {
    const payload = bodyOf(url);
    return app.inject({
      method: method as 'GET' | 'POST',
      url,
      remoteAddress,
      headers: { ...(payload ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(payload ? { payload } : {}),
    });
  };
  const get = (app: TestApp, url: string, remoteAddress: string, headers: Record<string, string> = {}) =>
    send(app, [url, 'GET'], remoteAddress, headers);
  /** Over a real socket, with its method and its body. */
  const sendRaw = (raw: Awaited<ReturnType<typeof listenRaw>>, path: string, method: string) => {
    const body = bodyOf(path.replaceAll('\\', '/'));
    return raw.send(path, {
      method,
      ...(body ? { body, headers: { 'content-type': 'application/json' } } : {}),
    });
  };

  it.each(ENDPOINTS)(
    'limits the OIDC endpoints per IP without a proxy header: %s',
    async (url, method, status) => {
      const { app } = await createOidcApp();
      const endpoint = [url, method] as const;
      for (let i = 0; i < OIDC_MAX; i++) {
        expect((await send(app, endpoint, '203.0.113.1')).statusCode, `#${i}`).toBe(status);
      }

      const limited = await send(app, endpoint, '203.0.113.1', { origin: 'https://localhost' });
      expect(limited.statusCode).toBe(429);
      expect(limited.headers['content-type']).toContain('application/problem+json');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      expect(limited.headers.location).toBeUndefined();
      expect(limited.headers['set-cookie']).toBeUndefined();
      expect(limited.headers['access-control-allow-origin']).toBe('https://localhost');
      expect(limited.json()).toEqual({ type: 'about:blank', title: expect.any(String), status: 429 });

      // Only that IP and that endpoint.
      expect((await send(app, endpoint, '203.0.113.2')).statusCode).toBe(status);
      for (const other of ENDPOINTS.filter(([endpointUrl]) => endpointUrl !== url)) {
        expect((await send(app, other, '203.0.113.1')).statusCode, other[0]).toBe(other[2]);
      }
      expect((await get(app, '/api/auth/get-session', '203.0.113.1')).statusCode).toBe(200);
    },
  );

  it('counts the forwarded IP behind a proxy', async () => {
    const { app } = await createOidcApp();
    const url = '/api/auth/oidc/complete';
    const from = (ip: string) => get(app, url, '10.0.0.1', { 'x-forwarded-for': ip });
    for (let i = 0; i < OIDC_MAX; i++) await from('203.0.113.1');
    expect((await from('203.0.113.1')).statusCode).toBe(429);
    expect((await from('203.0.113.2')).statusCode).toBe(302);
  });

  it.each(ENDPOINTS.filter(([url]) => !url.includes('/callback/') && !url.endsWith('/complete')))(
    'does not bypass the limit with dot segments: %s',
    async (url, method, status) => {
      const { app } = await createOidcApp();
      const raw = await listenRaw(app);
      const at = async (path: string) => (await sendRaw(raw, path, method)).status;
      const name = url.slice('/api/auth/oidc/'.length);
      const variants = [
        url,
        `/api/auth/x/../oidc/${name}`,
        `/api/auth/x/%2e%2e/oidc/${name}`,
        `/api/auth/./oidc/${name}`,
        `/api/auth/x\\..\\oidc\\${name}`,
      ];
      for (let i = 0; i < OIDC_MAX; i++) {
        expect(await at(variants[i % variants.length] ?? ''), `#${i}`).toBe(status);
      }
      for (const path of variants) expect(await at(path), path).toBe(429);

      // Any other spelling does not reach an OIDC endpoint: nothing to bypass.
      for (const path of [
        `${url}/`,
        `/api/auth/oidc//${name}`,
        `/api/auth//oidc/${name}`,
        `/api/auth/OIDC/${name}`,
        `/api/auth/oidc/%${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
        `/api/auth/oidc%2f${name}`,
        `/api/auth/x/..%2foidc/${name}`,
      ]) {
        expect(await at(path), path).toBe(404);
      }
      if (method === 'GET') {
        expect(await at('/api/auth/callback/oidc/')).toBe(404);
        // An encoded id is another provider for Better Auth.
        expect(await at('/api/auth/callback/%6fidc?code=x')).toBe(302);
      }
      await app.close();
    },
  );

  /** Spellings that reach the endpoint although the URL, as written, does not start with `/api/`. */
  const SPELLINGS: [string, (path: string) => string][] = [
    ['an encoded prefix', (path) => `/%61pi/auth/../..${path}`],
    ['encoded dots', (path) => `/ap%69/auth/%2e%2e/%2e%2e${path}`],
    [
      'an encoded prefix in place',
      (path) => `/%61pi/auth/../../api/auth/x/..${path.slice('/api/auth'.length)}`,
    ],
    ['backslashes', (path) => `/%61pi/auth/..\\..${path.replaceAll('/', '\\')}`],
    ['the absolute form', (path) => `http://localhost${path}`],
    ['the absolute form of another host', (path) => `https://other.example.com${path}`],
    ['the absolute form with an encoded prefix', (path) => `http://localhost/%61pi/auth/../..${path}`],
  ];
  it.each(
    ENDPOINTS.flatMap(([endpoint, method, status]) =>
      SPELLINGS.map(([name, spell]) => [endpoint, name, spell, method, status] as const),
    ),
  )('does not bypass the limit of %s with %s', async (endpoint, _name, spell, method, status) => {
    const { app } = await createOidcApp();
    const raw = await listenRaw(app);
    // The body goes by the endpoint, whatever the spelling.
    const at = (path: string) =>
      raw.send(path, {
        method,
        ...(bodyOf(endpoint) ? { body: EXCHANGE_BODY, headers: { 'content-type': 'application/json' } } : {}),
      });
    for (let i = 0; i < OIDC_MAX; i++) {
      expect((await at(spell(endpoint))).status, `#${i}`).toBe(status);
    }
    const limited = await at(spell(endpoint));
    expect(limited.status).toBe(429);
    expect(limited.headers['content-type']).toContain('application/problem+json');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    // A single bucket for every spelling.
    expect((await at(endpoint)).status).toBe(429);
    await app.close();
  });

  it.each(ENDPOINTS)('counts every method together: %s', async (url, method) => {
    const { app } = await createOidcApp();
    const raw = await listenRaw(app);
    const methods = ['GET', 'HEAD', 'POST'];
    for (let i = 0; i < OIDC_MAX; i++) {
      const current = methods[i % methods.length] ?? method;
      expect((await sendRaw(raw, url, current)).status, `${current} #${i}`).not.toBe(429);
    }
    for (const current of methods) expect((await sendRaw(raw, url, current)).status, current).toBe(429);
    await app.close();
  });

  it('adds CORS to a rate-limited exchange', async () => {
    const { app } = await createOidcApp();
    const exchange = ['/api/auth/oidc/exchange', 'POST'] as const;
    const fromApp = { origin: 'https://localhost' };
    for (let i = 0; i < OIDC_MAX; i++) {
      const response = await send(app, exchange, '203.0.113.1', fromApp);
      expect(response.statusCode, `#${i}`).toBe(400);
      expect(response.headers['access-control-allow-origin']).toBe('https://localhost');
    }
    const limited = await send(app, exchange, '203.0.113.1', fromApp);
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(limited.headers['content-type']).toContain('application/problem+json');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    // Without CORS for any other origin.
    const other = await send(app, exchange, '203.0.113.1', { origin: 'https://evil.example' });
    expect(other.statusCode).toBe(429);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it.each(ENDPOINTS)('does not share a bucket between IPs in production: %s', async (url, method, status) => {
    const { app } = await createOidcApp(PRODUCTION);
    for (let i = 0; i < 6 * OIDC_MAX; i++) {
      const response = await send(app, [url, method], `203.0.113.${(i % 6) + 1}`);
      expect(response.statusCode, `#${i}`).toBe(status);
      // The status is not enough: on the callback, a 429 of Better Auth would become a redirect too.
      expect(String(response.headers.location), `#${i}`).not.toContain('provider_error');
    }
  });

  it.each([
    ['without OIDC', {}],
    ['with OIDC', OIDC_ENV],
  ])('keeps the Better Auth limit on other auth routes: %s', async (name, env) => {
    const { app } = await createTestApp({ ...PRODUCTION, ...env }, { fetch: createFakeIdp().fetch });
    const signIn = () =>
      app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        // Its own IP: the counters of Better Auth are shared by the whole process.
        headers: { origin: TEST_BASE_URL, 'x-forwarded-for': `198.51.100.${name.length}` },
        payload: { email: 'nobody@example.com', password: 'wrong-password' },
      });
    for (let i = 0; i < 3; i++) expect((await signIn()).statusCode).toBe(401);
    const limited = await signIn();
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['content-type']).toContain('application/json');
    expect(limited.json()).toEqual({ message: 'Too many requests. Please try again later.' });
    expect(Number(limited.headers['x-retry-after'])).toBeGreaterThan(0);
    expect(limited.headers['retry-after']).toBeUndefined();
  });

  it('answers a failed callback with a redirect until the limit', async () => {
    const { app } = await createOidcApp();
    const response = await get(app, '/api/auth/callback/oidc', '203.0.113.1');
    expect(response.headers.location).toContain('/api/auth/oidc/complete?error=state_not_found');
    const end = await get(app, String(response.headers.location), '203.0.113.1');
    expect(end.headers.location).toBe(errorUrl('flow_expired'));
  });
});
