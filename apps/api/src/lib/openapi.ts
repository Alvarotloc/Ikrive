import type { FastifyDynamicSwaggerOptions, SwaggerTransform } from '@fastify/swagger';
import type { FastifySchema } from 'fastify';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';
import { z } from 'zod';

/**
 * Response of a route that answers 204. `@fastify/swagger` leaves out the `content` of a `type: 'null'`
 * schema. Typed as no payload: the handlers answer `reply.status(204).send()`, and Fastify does not run
 * the serializer for an `undefined` payload (with `z.null()` as is, `send()` would demand a `null`).
 */
export const NO_CONTENT = z.null().describe('Sin contenido') as z.ZodType as z.ZodType<undefined>;

/** OpenAPI details of a route that zod cannot describe: files in the response or in a multipart body. */
export interface OpenApiRouteDoc {
  /** File response: status (200 by default), MIME types and description. */
  file?: { status?: number; contentTypes: string[]; description: string };
  /** Multipart body with a `file` field. */
  multipart?: { description: string };
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * In `config` and not in `schema`: the zod compilers would compile a JSON schema there (the
     * serializer throws with one that is not zod, and the validator would run on a multipart body).
     */
    openapi?: OpenApiRouteDoc;
  }
}

/**
 * Routes left out of the document, by prefix: the Better Auth bridge, the admin routes and the token
 * management (a token gets a 403 there), the login screen config and the documentation itself.
 */
const EXCLUDED_PREFIXES = [
  '/api/auth/',
  '/api/admin/',
  '/api/me/api-tokens',
  '/api/public/auth-config',
  '/api/openapi.json',
  '/api/docs',
];

/** Whether a route (its Fastify URL) stays out of the document. Only `/api/` routes are documented. */
export function isExcludedFromOpenApi(url: string): boolean {
  if (!url.startsWith('/api/')) return true;
  return EXCLUDED_PREFIXES.some((prefix) => url === prefix || url.startsWith(prefix));
}

/** Operations that need no session nor token (`METHOD url`, with the Fastify URL). */
export const PUBLIC_OPERATIONS: ReadonlySet<string> = new Set([
  'GET /api/health',
  'GET /api/public/reports/:token',
  'GET /api/calendar/:file',
]);

const BINARY = { type: 'string', format: 'binary' } as const;

/** Tag of an operation, for the navigation of the reference page: the resource under a vehicle, or the first segment. */
function tagOf(url: string): string {
  const [first = '', , nested] = url.slice('/api/'.length).split('/');
  const segment = first === 'vehicles' && nested ? nested : first;
  return segment.replace(/\.\w+$/, '');
}

/**
 * Hides the excluded routes and, for the rest, turns the zod schemas into JSON Schema and adds what zod
 * cannot say: file responses and multipart bodies (`config.openapi`), public operations and a tag.
 */
export const openApiTransform: SwaggerTransform = (document) => {
  const { url, route } = document;
  if (isExcludedFromOpenApi(url)) return { schema: { hide: true } as FastifySchema, url };

  const transformed = jsonSchemaTransform(document);
  const schema: Record<string, unknown> = { ...transformed.schema };
  const doc = route.config?.openapi;

  if (doc?.file) {
    const { status = 200, contentTypes, description } = doc.file;
    const content = Object.fromEntries(contentTypes.map((type) => [type, { schema: BINARY }]));
    schema.response = {
      ...(schema.response as Record<string, unknown> | undefined),
      [status]: { description, content },
    };
  }
  if (doc?.multipart) {
    schema.consumes = ['multipart/form-data'];
    schema.body = {
      type: 'object',
      description: doc.multipart.description,
      required: ['file'],
      properties: { file: BINARY },
    };
  }
  if ([route.method].flat().some((method) => PUBLIC_OPERATIONS.has(`${method} ${url}`))) {
    schema.security = [];
  }
  schema.tags = [tagOf(url)];

  return { schema: schema as FastifySchema, url: transformed.url };
};

/** Options of `@fastify/swagger`: an OpenAPI 3.1 document built from the routes, with the API token scheme. */
export const swaggerOptions = (version: string): FastifyDynamicSwaggerOptions => ({
  mode: 'dynamic',
  openapi: {
    openapi: '3.1.0',
    info: {
      title: 'Ikrive API',
      version,
      description:
        'API de Ikrive. Autentícate con un token personal (Ajustes › Tokens de API) en la cabecera `Authorization: Bearer ikv_…`.',
    },
    components: {
      securitySchemes: {
        apiToken: {
          type: 'http',
          scheme: 'bearer',
          description: 'Token personal creado en Ajustes › Tokens de API (`ikv_…`).',
        },
      },
    },
    security: [{ apiToken: [] }],
  },
  transform: openApiTransform,
  transformObject: jsonSchemaTransformObject,
});
