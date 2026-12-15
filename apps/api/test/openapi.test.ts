import { Validator } from '@seriousme/openapi-schema-validator';
import type { FastifyServerOptions, RouteOptions } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './helpers';

/** Method and URL of each route registered while building the app. */
const routes = vi.hoisted(() => [] as { method: string; url: string }[]);

// The real factory, with an `onRoute` hook on the root: it sees the routes of every plugin, with their prefix.
vi.mock('fastify', async (importOriginal) => {
  const original = await importOriginal<typeof import('fastify')>();
  const factory = ((options?: FastifyServerOptions) => {
    const app = original.default(options);
    app.addHook('onRoute', (route: RouteOptions) => {
      for (const method of [route.method].flat()) routes.push({ method, url: route.url });
    });
    return app;
  }) as typeof original.default;
  return { ...original, default: factory, fastify: factory };
});

/**
 * Routes that stay out of the document, written here on purpose (not imported from `lib/openapi.ts`):
 * widening the exclusion, or hiding a route some other way, has to break this test.
 */
const EXCLUDED = [
  '/api/auth/',
  '/api/admin/',
  '/api/me/api-tokens',
  '/api/public/auth-config',
  '/api/openapi.json',
  '/api/docs',
];

interface MediaType {
  schema?: Schema;
}

interface Schema {
  type?: string | string[];
  format?: string;
  minimum?: number;
  maximum?: number;
  required?: string[];
  properties?: Record<string, Schema>;
}

interface Operation {
  security?: unknown[];
  requestBody?: { content: Record<string, MediaType> };
  responses: Record<string, { description: string; content?: Record<string, MediaType> }>;
}

interface OpenApiDocument {
  openapi: string;
  security?: unknown[];
  components?: { securitySchemes?: Record<string, unknown> };
  paths: Record<string, Record<string, Operation>>;
}

const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

/** Every operation of the document as `METHOD /path`. */
function operations(doc: OpenApiDocument): Map<string, Operation> {
  const result = new Map<string, Operation>();
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (HTTP_METHODS.has(method)) result.set(`${method.toUpperCase()} ${path}`, operation);
    }
  }
  return result;
}

const isSuccess = (status: string) => /^2\d\d$/.test(status);

describe('OpenAPI document', () => {
  let app: Awaited<ReturnType<typeof createTestApp>>['app'];
  let doc: OpenApiDocument;
  let ops: Map<string, Operation>;

  const operation = (key: string) => {
    const found = ops.get(key);
    expect(found, key).toBeDefined();
    return found as Operation;
  };

  beforeAll(async () => {
    ({ app } = await createTestApp());
    const response = await app.inject({ method: 'GET', url: '/api/openapi.json' });
    doc = response.json<OpenApiDocument>();
    ops = operations(doc);
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves a valid OpenAPI 3.1 document', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/openapi.json' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(doc.openapi).toMatch(/^3\.1\./);
    const result = await new Validator().validate(response.json());
    expect(result.valid, JSON.stringify(result.errors, null, 2)).toBe(true);
  });

  it('declares the API token security scheme', () => {
    expect(doc.components?.securitySchemes?.apiToken).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(doc.security).toEqual([{ apiToken: [] }]);

    const open = [...ops].filter(([, op]) => Array.isArray(op.security) && op.security.length === 0);
    expect(open.map(([key]) => key).sort()).toEqual(
      ['GET /api/calendar/{file}', 'GET /api/health', 'GET /api/public/reports/{token}'].sort(),
    );
  });

  it('describes the odometer reading body', () => {
    const body = operation('POST /api/vehicles/{id}/odometer').requestBody?.content['application/json']
      ?.schema;

    expect(body?.required).toEqual(expect.arrayContaining(['date', 'value']));
    expect(body?.properties?.date).toMatchObject({ type: 'string', format: 'date' });
    expect(body?.properties?.value).toMatchObject({ type: 'integer', minimum: 0, maximum: 9999999 });
  });

  it('documents every data route', () => {
    const expected = new Set(
      routes
        .filter(({ method, url }) => method !== 'HEAD' && url.startsWith('/api/'))
        .filter(({ url }) => !EXCLUDED.some((prefix) => url.startsWith(prefix)))
        .map(({ method, url }) => `${method} ${url.replace(/:(\w+)/g, '{$1}')}`),
    );

    // Not vacuous: the hook captured the routes and the one of the Home Assistant example is there.
    expect(expected.size).toBeGreaterThan(50);
    expect(expected).toContain('POST /api/vehicles/{id}/odometer');
    expect([...ops.keys()].sort()).toEqual([...expected].sort());
  });

  it('leaves out admin, auth, token management and its own routes', () => {
    const leaked = Object.keys(doc.paths).filter((path) =>
      EXCLUDED.some((prefix) => path.startsWith(prefix)),
    );

    expect(leaked).toEqual([]);
    // The excluded routes do exist: the filter above is not empty by chance.
    expect(routes.map((route) => route.url)).toEqual(
      expect.arrayContaining(['/api/auth/*', '/api/admin/users', '/api/me/api-tokens', '/api/docs']),
    );
  });

  it('documents an explicit success response for every operation', () => {
    const undescribed = [...ops]
      .filter(
        ([, op]) =>
          !Object.entries(op.responses).some(
            ([status, response]) => isSuccess(status) && response.description !== 'Default Response',
          ),
      )
      .map(([key]) => key);

    expect(ops.size).toBeGreaterThan(0);
    expect(undescribed).toEqual([]);
  });

  it('documents no-content responses without content', () => {
    for (const key of ['DELETE /api/vehicles/{id}', 'DELETE /api/vehicles/{id}/odometer/{readingId}']) {
      const response = operation(key).responses['204'];
      expect(response, key).toBeDefined();
      expect(response?.description, key).not.toBe('Default Response');
      expect(response?.content, key).toBeUndefined();
    }
  });

  it('documents file responses as binary', () => {
    const files: [string, string][] = [
      ['GET /api/vehicles/{id}/photo', 'image/webp'],
      ['GET /api/vehicles/{id}/report.pdf', 'application/pdf'],
      ['GET /api/public/reports/{token}', 'application/pdf'],
      ['GET /api/calendar/{file}', 'text/calendar'],
      ['GET /api/me/export', 'application/zip'],
      ['GET /api/vehicles/{id}/maintenance/{recordId}/attachments/{attachmentId}', 'application/pdf'],
      ['GET /api/vehicles/{id}/documents/{documentId}/attachments/{attachmentId}/thumbnail', 'image/webp'],
    ];

    for (const [key, type] of files) {
      const response = operation(key).responses['200'];
      expect(response?.content?.[type]?.schema, key).toEqual({ type: 'string', format: 'binary' });
    }
  });

  it('documents multipart uploads', () => {
    const uploads = [
      'PUT /api/vehicles/{id}/photo',
      'POST /api/vehicles/{id}/maintenance/{recordId}/attachments',
      'POST /api/vehicles/{id}/documents/{documentId}/attachments',
      'POST /api/vehicles/{id}/csv-import',
      'POST /api/me/import',
    ];

    for (const key of uploads) {
      const content = operation(key).requestBody?.content;
      expect(Object.keys(content ?? {}), key).toEqual(['multipart/form-data']);
      const schema = content?.['multipart/form-data']?.schema;
      expect(schema?.required, key).toEqual(['file']);
      expect(schema?.properties?.file, key).toEqual({ type: 'string', format: 'binary' });
    }
  });
});

describe('API reference page', () => {
  let app: Awaited<ReturnType<typeof createTestApp>>['app'];

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the spec and the docs page without authentication', async () => {
    for (const url of ['/api/openapi.json', '/api/docs']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
    }
  });

  it('serves the reference page without inline scripts or external resources', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/docs' });
    const html = response.body;

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    const urls = [...html.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((match) => match[1]);
    expect(urls).toEqual(
      expect.arrayContaining([
        '/api/docs/swagger-ui.css',
        '/api/docs/swagger-ui-bundle.js',
        '/api/docs/init.js',
      ]),
    );
    expect(urls.filter((url) => !url?.startsWith('/api/docs/'))).toEqual([]);
    expect(html.match(/<script\b[^>]*>/g)?.filter((tag) => !/\bsrc=/.test(tag))).toEqual([]);
    expect(html).not.toMatch(/https?:\/\//);

    const csp = String(response.headers['content-security-policy']);
    const scriptSrc = csp
      .split(';')
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith('script-src '));
    expect(scriptSrc?.split(/\s+/)).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
  });

  it('serves the Swagger UI assets', async () => {
    const bundle = await app.inject({ method: 'GET', url: '/api/docs/swagger-ui-bundle.js' });
    const css = await app.inject({ method: 'GET', url: '/api/docs/swagger-ui.css' });
    const init = await app.inject({ method: 'GET', url: '/api/docs/init.js' });

    for (const response of [bundle, css, init]) expect(response.statusCode).toBe(200);
    expect(bundle.headers['content-type']).toMatch(/^text\/javascript/);
    expect(init.headers['content-type']).toMatch(/^text\/javascript/);
    expect(css.headers['content-type']).toMatch(/^text\/css/);
    expect(bundle.body).toContain('SwaggerUIBundle');
    expect(init.body).toContain("url: '/api/openapi.json'");
    expect(init.body).toContain('validatorUrl: null');
  });

  it('answers 404 for unknown docs assets', async () => {
    for (const url of ['/api/docs/index.css', '/api/docs/../package.json']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(404);
      expect(response.headers['content-type'], url).toMatch(/^application\/problem\+json/);
    }
  });
});
