import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './helpers';
import { createOidcApp, PROVIDER_NAME, type TestApp } from './oidc-provider';

const getConfig = (app: TestApp, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url: '/api/public/auth-config', headers });

const untilAvailable = (app: TestApp) =>
  vi.waitFor(async () => expect((await getConfig(app)).json().oidc).not.toBeNull());

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/public/auth-config', () => {
  it('answers null without OIDC', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const { app } = await createTestApp({}, { fetch });
    const response = await getConfig(app);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ oidc: null });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('announces the provider name and nothing else', async () => {
    const { app } = await createOidcApp();
    await untilAvailable(app);
    const response = await getConfig(app);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.json()).toEqual({ oidc: { name: PROVIDER_NAME } });
  });

  it('answers null at once while discovery hangs or fails', async () => {
    const hanging = await createOidcApp({}, { prepare: (idp) => idp.hanging.add('discovery') });
    for (let i = 0; i < 3; i++) expect((await getConfig(hanging.app)).json()).toEqual({ oidc: null });
    // The request is still in flight: nobody waited for it, and there is only one.
    expect(hanging.idp.requests).toHaveLength(1);

    const failing = await createOidcApp({}, { prepare: (idp) => idp.failing.set('discovery', 503) });
    const response = await getConfig(failing.app);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ oidc: null });
  });

  it('announces the provider after it recovers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { app, idp } = await createOidcApp({}, { prepare: (idp) => idp.failing.set('discovery', 503) });
    idp.failing.clear();
    vi.setSystemTime(Date.now() + 29_000);
    expect((await getConfig(app)).json()).toEqual({ oidc: null });
    expect(idp.requests).toHaveLength(1);

    vi.setSystemTime(Date.now() + 2_000);
    // This one starts the retry but does not wait for it.
    expect((await getConfig(app)).json()).toEqual({ oidc: null });
    await untilAvailable(app);
    expect(idp.requests).toHaveLength(2);
  });

  it('adds CORS headers for the app', async () => {
    const { app } = await createOidcApp();
    const allowed = await getConfig(app, { origin: 'https://localhost' });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://localhost');
    const other = await getConfig(app, { origin: 'https://evil.example' });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
