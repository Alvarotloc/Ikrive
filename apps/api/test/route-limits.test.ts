import type { FastifyServerOptions, RouteOptions } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { createTestApp } from './helpers';

/** What matters of each route registered while building the app. */
interface RegisteredRoute {
  method: string;
  url: string;
  rateLimit: unknown;
  exposeHeadRoute: boolean | undefined;
}

const routes = vi.hoisted(() => [] as RegisteredRoute[]);

// The real factory, with an `onRoute` hook on the root: it sees the routes of every plugin, with their prefix,
// and the automatic HEAD of a GET as a route of its own with the `config` of that GET.
vi.mock('fastify', async (importOriginal) => {
  const original = await importOriginal<typeof import('fastify')>();
  const factory = ((options?: FastifyServerOptions) => {
    const app = original.default(options);
    app.addHook('onRoute', (route: RouteOptions) => {
      for (const method of [route.method].flat()) {
        routes.push({
          method,
          url: route.url,
          rateLimit: (route.config as { rateLimit?: unknown } | undefined)?.rateLimit,
          exposeHeadRoute: route.exposeHeadRoute,
        });
      }
    });
    return app;
  }) as typeof original.default;
  return { ...original, default: factory, fastify: factory };
});

describe('route limits', () => {
  it('registers no automatic HEAD on the routes with their own limit', async () => {
    // Ready once built: every route is registered.
    const { app } = await createTestApp();

    const limited = routes.filter((route) => route.method === 'GET' && route.rateLimit);
    // Not vacuous: the hook captured the routes it has to check.
    expect(limited.map((route) => route.url)).toEqual(
      expect.arrayContaining(['/api/public/reports/:token', '/api/vehicles/:id/report.pdf']),
    );
    // The automatic HEAD would render the response too, under a counter of its own.
    expect(limited.filter((route) => route.exposeHeadRoute !== false).map((route) => route.url)).toEqual([]);
    // An explicit HEAD goes under the global limit; the automatic one inherits the `config` of its GET.
    expect(
      routes.filter((route) => route.method === 'HEAD' && route.rateLimit).map((route) => route.url),
    ).toEqual([]);
    await app.close();
  });
});
