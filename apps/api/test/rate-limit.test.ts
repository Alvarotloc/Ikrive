import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestApp, listenRaw, TEST_BASE_URL } from './helpers';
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

    for (let i = 0; i < MAX + 20; i++) {
      for (const url of urls) {
        const response = await app.inject({ method: 'GET', url });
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
});

describe('OIDC rate limit', () => {
  const OIDC_MAX = 20;
  const ENDPOINTS = ['/api/auth/oidc/login', '/api/auth/oidc/complete', '/api/auth/callback/oidc'];
  const PRODUCTION = { NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(32), LOG_LEVEL: 'silent' };

  const get = (app: TestApp, url: string, remoteAddress: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, remoteAddress, headers });

  it.each(ENDPOINTS)('limits the OIDC endpoints per IP without a proxy header: %s', async (url) => {
    const { app } = await createOidcApp();
    for (let i = 0; i < OIDC_MAX; i++) {
      expect((await get(app, url, '203.0.113.1')).statusCode, `#${i}`).toBe(302);
    }

    const limited = await get(app, url, '203.0.113.1', { origin: 'https://localhost' });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['content-type']).toContain('application/problem+json');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.headers.location).toBeUndefined();
    expect(limited.headers['set-cookie']).toBeUndefined();
    expect(limited.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(limited.json()).toEqual({ type: 'about:blank', title: expect.any(String), status: 429 });

    // Only that IP and that endpoint.
    expect((await get(app, url, '203.0.113.2')).statusCode).toBe(302);
    for (const other of ENDPOINTS.filter((endpoint) => endpoint !== url)) {
      expect((await get(app, other, '203.0.113.1')).statusCode, other).toBe(302);
    }
    expect((await get(app, '/api/auth/get-session', '203.0.113.1')).statusCode).toBe(200);
  });

  it('counts the forwarded IP behind a proxy', async () => {
    const { app } = await createOidcApp();
    const url = '/api/auth/oidc/complete';
    const from = (ip: string) => get(app, url, '10.0.0.1', { 'x-forwarded-for': ip });
    for (let i = 0; i < OIDC_MAX; i++) await from('203.0.113.1');
    expect((await from('203.0.113.1')).statusCode).toBe(429);
    expect((await from('203.0.113.2')).statusCode).toBe(302);
  });

  it('does not bypass the limit with dot segments', async () => {
    const { app } = await createOidcApp();
    const raw = await listenRaw(app);
    const send = async (path: string) => (await raw.send(path)).status;
    const variants = [
      '/api/auth/oidc/login',
      '/api/auth/x/../oidc/login',
      '/api/auth/x/%2e%2e/oidc/login',
      '/api/auth/./oidc/login',
      '/api/auth/x\\..\\oidc\\login',
    ];
    for (let i = 0; i < OIDC_MAX; i++) {
      expect(await send(variants[i % variants.length] ?? ''), `#${i}`).toBe(302);
    }
    for (const path of variants) expect(await send(path), path).toBe(429);

    // Any other spelling does not reach an OIDC endpoint: nothing to bypass.
    for (const path of [
      '/api/auth/oidc/login/',
      '/api/auth/oidc//login',
      '/api/auth//oidc/login',
      '/api/auth/OIDC/login',
      '/api/auth/oidc/%6cogin',
      '/api/auth/oidc%2flogin',
      '/api/auth/x/..%2foidc/login',
      '/api/auth/callback/oidc/',
    ]) {
      expect(await send(path), path).toBe(404);
    }
    // An encoded id is another provider for Better Auth.
    expect(await send('/api/auth/callback/%6fidc?code=x')).toBe(302);
    await app.close();
  });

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
    ENDPOINTS.flatMap((endpoint) => SPELLINGS.map(([name, spell]) => [endpoint, name, spell] as const)),
  )('does not bypass the limit of %s with %s', async (endpoint, _name, spell) => {
    const { app } = await createOidcApp();
    const { send } = await listenRaw(app);
    for (let i = 0; i < OIDC_MAX; i++) {
      expect((await send(spell(endpoint))).status, `#${i}`).toBe(302);
    }
    const limited = await send(spell(endpoint));
    expect(limited.status).toBe(429);
    expect(limited.headers['content-type']).toContain('application/problem+json');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    // A single bucket for every spelling.
    expect((await send(endpoint)).status).toBe(429);
    await app.close();
  });

  it.each(ENDPOINTS)('does not share a bucket between IPs in production: %s', async (url) => {
    const { app } = await createOidcApp(PRODUCTION);
    for (let i = 0; i < 6 * OIDC_MAX; i++) {
      const response = await get(app, url, `203.0.113.${(i % 6) + 1}`);
      expect(response.statusCode, `#${i}`).toBe(302);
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
