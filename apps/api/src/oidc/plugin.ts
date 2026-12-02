import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import { APIError, createAuthEndpoint, getSessionFromCtx } from 'better-auth/api';
import { deleteSessionCookie, expireCookie, setSessionCookie } from 'better-auth/cookies';
import { generateIdTokenNonce, generateState } from 'better-auth/oauth2';
import { z } from 'zod';
import {
  type OidcClient,
  oidcAppCodeUrl,
  oidcErrorUrl,
  oidcLinkedUrl,
  oidcSuccessUrl,
  toOidcErrorCode,
} from './errors';
import { createOidcProvider, OIDC_PROVIDER_ID, type OidcProviderDeps } from './provider';

const BASE_PATH = '/api/auth';
/** Routes inside Better Auth, without its base path. */
const LOGIN_ROUTE = '/oidc/login';
const COMPLETE_ROUTE = '/oidc/complete';
const LINK_ROUTE = '/oidc/link';
const EXCHANGE_ROUTE = '/oidc/exchange';
export const OIDC_CALLBACK_ROUTE = `/callback/${OIDC_PROVIDER_ID}`;
/** Every `/oidc/*` route, as a pattern of Better Auth. */
export const OIDC_ROUTES = '/oidc/*';

export const OIDC_COMPLETE_PATH = `${BASE_PATH}${COMPLETE_ROUTE}`;
export const OIDC_CALLBACK_PATH = `${BASE_PATH}${OIDC_CALLBACK_ROUTE}`;
/** Full paths of the endpoints of the flows, each one with its own rate limit. */
export const OIDC_PATHS = [
  `${BASE_PATH}${LOGIN_ROUTE}`,
  OIDC_CALLBACK_PATH,
  OIDC_COMPLETE_PATH,
  `${BASE_PATH}${LINK_ROUTE}`,
  `${BASE_PATH}${EXCHANGE_ROUTE}`,
] as const;

const FLOW_COOKIE = 'oidc_flow';
const FLOW_COOKIE_SECONDS = 10 * 60;

/** PKCE challenge of the app (always S256): 43 characters of base64url. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
/** The code of the app is valid this long, and only once. */
const APP_CODE_MS = 2 * 60 * 1000;
const APP_CODE_PREFIX = 'oidc-app:';

/**
 * Content of the signed cookie that ties the end of the flow to the browser that started it. `proof`:
 * SHA-256 of the `done` that only the callback of this flow redirects with.
 */
const flowSchema = z.discriminatedUnion('client', [
  z.object({ client: z.literal('web'), startedAt: z.number() }),
  z.object({ client: z.literal('link'), startedAt: z.number(), proof: z.string() }),
  z.object({
    client: z.literal('app'),
    startedAt: z.number(),
    proof: z.string(),
    challenge: z.string().regex(CHALLENGE),
  }),
]);
type OidcFlow = z.infer<typeof flowSchema>;

/** What the code of the app stands for, in `verification`. */
const appCodeSchema = z.object({ userId: z.string(), challenge: z.string().regex(CHALLENGE) });

function parseJson<T>(schema: z.ZodType<T>, value: string | null | undefined | false): T | null {
  if (!value) return null;
  try {
    return schema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

/** Whether two texts are equal, without telling where they differ. */
function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const loginQuery = z.union([
  z.object({ client: z.literal('web').default('web') }),
  z.object({ client: z.literal('app'), code_challenge: z.string().regex(CHALLENGE) }),
]);

const exchangeBody = z.object({
  code: z.string().min(1).max(256),
  codeVerifier: z.string().min(43).max(128),
});

/** How a flow starts: `link` with the user of the session, `app` with the challenge of the app. */
type FlowStart =
  | { client: 'web' }
  | { client: 'link'; userId: string; email: string }
  | { client: 'app'; challenge: string };

const invalidCode = () => new APIError('BAD_REQUEST', { code: 'INVALID_CODE', message: 'Invalid code' });

/**
 * OIDC login (`web` and `app`) and explicit link on top of Better Auth's callback. `baseUrl` has no
 * trailing slash.
 */
export function oidcPlugin({ baseUrl, ...deps }: OidcProviderDeps & { baseUrl: string }) {
  const provider = createOidcProvider(deps);
  const { discovery } = deps;

  /**
   * State, signed cookie of the flow and authorization URL; the discovery must be ready. In `link` and
   * `app`, a correct callback goes on to `complete` with a `done` that only the cookie can check.
   */
  async function startFlow(ctx: GenericEndpointContext, start: FlowStart, startedAt: number) {
    const completeUrl = `${ctx.context.baseURL}${COMPLETE_ROUTE}`;
    const done = start.client === 'web' ? null : randomBytes(32).toString('base64url');
    const callbackURL = done ? `${completeUrl}?done=${done}` : completeUrl;
    const idTokenNonce = generateIdTokenNonce(provider);
    // Better Auth reads the destinations from the body: fixed here, never from the client.
    const { state, codeVerifier } = await generateState(
      { ...ctx, body: { callbackURL, errorCallbackURL: completeUrl } },
      {
        idTokenNonce,
        ...(start.client === 'link' ? { link: { userId: start.userId, email: start.email } } : {}),
      },
    );
    const url = await provider.createAuthorizationURL({
      state,
      codeVerifier,
      idTokenNonce,
      redirectURI: `${ctx.context.baseURL}${OIDC_CALLBACK_ROUTE}`,
    });
    const flow: OidcFlow =
      start.client === 'web'
        ? { client: 'web', startedAt }
        : start.client === 'link'
          ? { client: 'link', startedAt, proof: sha256(done ?? '') }
          : { client: 'app', startedAt, proof: sha256(done ?? ''), challenge: start.challenge };
    const cookie = ctx.context.createAuthCookie(FLOW_COOKIE, { maxAge: FLOW_COOKIE_SECONDS });
    await ctx.setSignedCookie(cookie.name, JSON.stringify(flow), ctx.context.secret, cookie.attributes);
    return url.toString();
  }

  /** Code for the app, stored only as its hash; the session of the browser is deleted. */
  async function handOver(
    ctx: GenericEndpointContext,
    session: { session: { token: string }; user: { id: string } },
    challenge: string,
  ) {
    const code = randomBytes(32).toString('base64url');
    await ctx.context.internalAdapter.createVerificationValue({
      identifier: `${APP_CODE_PREFIX}${sha256(code)}`,
      value: JSON.stringify({ userId: session.user.id, challenge }),
      expiresAt: new Date(Date.now() + APP_CODE_MS),
    });
    await ctx.context.internalAdapter.deleteSession(session.session.token);
    deleteSessionCookie(ctx);
    return oidcAppCodeUrl(baseUrl, code);
  }

  return {
    id: 'ikrive-oidc',
    init: (context) => ({ context: { socialProviders: [provider, ...context.socialProviders] } }),
    endpoints: {
      oidcLogin: createAuthEndpoint(LOGIN_ROUTE, { method: 'GET', query: loginQuery }, async (ctx) => {
        const startedAt = Date.now();
        const { query } = ctx;
        if (!(await discovery.refresh())) {
          throw ctx.redirect(oidcErrorUrl(baseUrl, 'provider_unavailable', query.client));
        }
        const start: FlowStart =
          query.client === 'app' ? { client: 'app', challenge: query.code_challenge } : { client: 'web' };
        throw ctx.redirect(await startFlow(ctx, start, startedAt));
      }),

      oidcLink: createAuthEndpoint(
        LINK_ROUTE,
        { method: 'POST', body: z.object({}).optional() },
        async (ctx) => {
          const startedAt = Date.now();
          // The state cookie must stay in the browser that comes back from the provider: web only.
          if (ctx.request?.headers.has('authorization') || ctx.headers?.has('authorization')) {
            throw new APIError('BAD_REQUEST', {
              code: 'COOKIE_SESSION_REQUIRED',
              message: 'Linking needs the session cookie of the web',
            });
          }
          const session = await getSessionFromCtx(ctx);
          if (!session) throw new APIError('UNAUTHORIZED');
          if (!(await discovery.refresh())) {
            throw new APIError('SERVICE_UNAVAILABLE', {
              code: 'PROVIDER_UNAVAILABLE',
              message: 'The identity provider is not available',
            });
          }
          const start: FlowStart = { client: 'link', userId: session.user.id, email: session.user.email };
          return ctx.json({ url: await startFlow(ctx, start, startedAt) });
        },
      ),

      oidcComplete: createAuthEndpoint(
        COMPLETE_ROUTE,
        {
          method: 'GET',
          query: z.object({ error: z.unknown().optional(), done: z.unknown().optional() }).optional(),
        },
        async (ctx) => {
          const cookie = ctx.context.createAuthCookie(FLOW_COOKIE);
          const flow = parseJson(flowSchema, await ctx.getSignedCookie(cookie.name, ctx.context.secret));
          expireCookie(ctx, cookie);
          if (!flow) throw ctx.redirect(oidcErrorUrl(baseUrl, 'flow_expired'));
          const fail = (client: OidcClient, code: Parameters<typeof oidcErrorUrl>[1]) =>
            ctx.redirect(oidcErrorUrl(baseUrl, code, client));
          const error = ctx.query?.error;
          if (error !== undefined) throw fail(flow.client, toOidcErrorCode(error));

          // Only the callback of this flow redirects with its `done`: not a link to `complete`.
          if (flow.client !== 'web') {
            const done = ctx.query?.done;
            if (typeof done !== 'string' || !sameText(sha256(done), flow.proof)) {
              throw fail(flow.client, 'flow_expired');
            }
          }
          const session = await getSessionFromCtx(ctx);
          if (!session) throw fail(flow.client, 'flow_expired');
          if (flow.client === 'link') throw ctx.redirect(oidcLinkedUrl(baseUrl));

          // Only a session created by this flow counts, not one the browser already had.
          if (session.session.createdAt.getTime() < flow.startedAt) throw fail(flow.client, 'flow_expired');
          if (flow.client === 'app') throw ctx.redirect(await handOver(ctx, session, flow.challenge));
          throw ctx.redirect(oidcSuccessUrl(baseUrl));
        },
      ),

      oidcExchange: createAuthEndpoint(
        EXCHANGE_ROUTE,
        { method: 'POST', body: exchangeBody },
        async (ctx) => {
          // Better Auth only checks the origin of a request with cookies; the app sends none.
          const origin = ctx.request?.headers.get('origin');
          if (origin != null && !ctx.context.isTrustedOrigin(origin, { allowRelativePaths: false })) {
            throw new APIError('FORBIDDEN', { code: 'INVALID_ORIGIN', message: 'Invalid origin' });
          }
          const { code, codeVerifier } = ctx.body;
          // Atomic and once: a wrong verifier also uses the code up.
          const row = await ctx.context.internalAdapter.consumeVerificationValue(
            `${APP_CODE_PREFIX}${sha256(code)}`,
          );
          const granted = row ? parseJson(appCodeSchema, row.value) : null;
          if (!granted || !sameText(sha256(codeVerifier), granted.challenge)) throw invalidCode();
          const user = await ctx.context.internalAdapter.findUserById(granted.userId);
          if (!user) throw invalidCode();
          // The hook of the sessions rejects a disabled user (403).
          const session = await ctx.context.internalAdapter.createSession(user.id);
          // Its `Set-Cookie` makes the bearer plugin answer `set-auth-token`.
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ user: { id: user.id } });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
