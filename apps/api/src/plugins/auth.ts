import { setTimeout } from 'node:timers/promises';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { type Auth, handleAuthRequest, REQUEST_RESET_PATH, type SessionUser } from '../auth';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../lib/errors';
import { withAuthLogging } from '../lib/logging';
import { apiTokenFromHeader } from '../lib/tokens';
import type { ApiTokensService } from '../modules/api-tokens/service';
import { OIDC_CALLBACK_PATH, OIDC_COMPLETE_PATH } from '../oidc/plugin';
import type { OidcTurn } from '../oidc/turn';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
    /** Personal API token that authenticated the request; `null` with a session (or none). */
    apiTokenId: string | null;
  }
  interface FastifyInstance {
    /**
     * preHandler that rejects unauthenticated requests and populates `request.user`. Accepts a session
     * (cookie or session bearer) and a personal API token (`Authorization: Bearer ikv_…`): use it only
     * for the user's own data. Routes that manage credentials or tokens use `requireSession`.
     */
    authenticate: (request: FastifyRequest) => Promise<void>;
    /** preHandler like `authenticate` that rejects personal API tokens (403): only a session gets in. */
    requireSession: (request: FastifyRequest) => Promise<void>;
    /** preHandler like `requireSession` that also rejects users without the `admin` role (403). */
    requireAdmin: (request: FastifyRequest) => Promise<void>;
  }
}

/** Returns the authenticated user. Use only in routes protected by `app.authenticate`. */
export function currentUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw new UnauthorizedError();
  return request.user;
}

/**
 * Requests per minute, per IP and OIDC endpoint. Without the global `allowList`, so that no exemption
 * added there opens this limit: the bridge has already resolved the endpoint, whatever its spelling.
 */
const OIDC_RATE_LIMIT = { max: 20, timeWindow: '1 minute', allowList: [] };

/** Better Auth only writes to the database if the account exists: no answer is faster than this. */
const REQUEST_RESET_MIN_MS = 300;

/** Runs `run` and settles like it, but never before `ms`. */
async function atLeast<T>(ms: number, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await run();
  } finally {
    // A loop: a timer can fire a little early.
    const left = () => ms - (performance.now() - start);
    for (let wait = left(); wait > 0; wait = left()) await setTimeout(wait);
  }
}

/**
 * URL for Better Auth. The host and the protocol come from the client or the proxy: if they do not form
 * a URL, or one that `Request` accepts (without credentials), the request is wrong, not the server.
 */
function requestUrl(request: FastifyRequest): URL {
  const base = `${request.protocol}://${request.host}`;
  const url = URL.canParse(request.url, base) ? new URL(request.url, base) : null;
  if (!url || url.username || url.password) throw new BadRequestError('Invalid host or protocol');
  return url;
}

export interface AuthPluginOptions {
  auth: Auth;
  /** Checks the personal API tokens of `Authorization: Bearer ikv_…`. */
  apiTokens: Pick<ApiTokensService, 'authenticate'>;
  /** OIDC endpoints, limited by IP here; `undefined` without OIDC. */
  oidcPaths?: readonly string[];
  /** Runs the OIDC callback inside its queue of writes; `undefined` without OIDC. */
  runTurn?: OidcTurn['run'];
}

export default fp(
  async (app: FastifyInstance, { auth, apiTokens, oidcPaths, runTurn }: AuthPluginOptions) => {
    app.decorateRequest('user', null);
    app.decorateRequest('apiTokenId', null);

    app.decorate('authenticate', async (request: FastifyRequest) => {
      // Decided by the prefix before Better Auth: its bearer plugin reads the same header.
      const raw = apiTokenFromHeader(request.headers.authorization);
      if (raw !== null) {
        const result = apiTokens.authenticate(raw);
        if (!result) throw new UnauthorizedError('Invalid API token');
        request.user = result.user;
        request.apiTokenId = result.tokenId;
        return;
      }
      const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
      if (!session) throw new UnauthorizedError();
      request.user = session.user;
    });

    app.decorate('requireSession', async (request: FastifyRequest) => {
      await app.authenticate(request);
      if (request.apiTokenId !== null) throw new ForbiddenError('Not allowed with an API token');
    });

    app.decorate('requireAdmin', async (request: FastifyRequest) => {
      await app.requireSession(request);
      if (currentUser(request).role !== 'admin') throw new ForbiddenError();
    });

    const oidcLimits = new Map(oidcPaths?.map((path) => [path, app.createRateLimit(OIDC_RATE_LIMIT)]));

    // Bridge Fastify <-> Better Auth's Fetch-based handler.
    app.route({
      method: ['GET', 'POST'],
      url: '/api/auth/*',
      async handler(request, reply) {
        // Account routes never accept a personal API token, valid or not: it is not even checked.
        if (apiTokenFromHeader(request.headers.authorization) !== null) {
          throw new ForbiddenError('Not allowed with an API token');
        }
        const url = requestUrl(request);
        // By the path Better Auth will route, so `/api/auth/x/../oidc/login` counts too.
        const limit = await oidcLimits.get(url.pathname)?.(request);
        if (limit && !limit.isAllowed && limit.isExceeded) {
          reply.header('retry-after', limit.ttlInSeconds);
          throw Object.assign(new Error('Rate limit exceeded'), { statusCode: 429 });
        }
        const authRequest = new Request(url, {
          method: request.method,
          headers: fromNodeHeaders(request.headers),
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
        });
        const handle = () => withAuthLogging(url.pathname, () => handleAuthRequest(auth, authRequest));
        const respond = () => (runTurn && url.pathname === OIDC_CALLBACK_PATH ? runTurn(handle) : handle());
        const response = await (url.pathname === REQUEST_RESET_PATH
          ? atLeast(REQUEST_RESET_MIN_MS, respond)
          : respond());
        // The browser is here coming from the provider: it gets a page, never Better Auth's JSON.
        if (oidcLimits.has(url.pathname) && url.pathname === OIDC_CALLBACK_PATH && response.status >= 400) {
          return reply.redirect(`${OIDC_COMPLETE_PATH}?error=provider_error`);
        }
        reply.status(response.status);
        // CORS headers come only from the CORS plugin: Better Auth's (the bearer plugin sets
        // `access-control-expose-headers`) would override them.
        response.headers.forEach((value, key) => {
          if (key !== 'set-cookie' && !key.startsWith('access-control-')) reply.header(key, value);
        });
        const cookies = response.headers.getSetCookie();
        if (cookies.length > 0) reply.header('set-cookie', cookies);
        return reply.send(response.body ? await response.text() : null);
      },
    });
  },
);
