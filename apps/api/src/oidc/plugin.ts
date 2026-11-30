import type { BetterAuthPlugin } from 'better-auth';
import { createAuthEndpoint, getSessionFromCtx } from 'better-auth/api';
import { expireCookie } from 'better-auth/cookies';
import { generateIdTokenNonce, generateState } from 'better-auth/oauth2';
import { z } from 'zod';
import { oidcErrorUrl, oidcSuccessUrl, toOidcErrorCode } from './errors';
import { createOidcProvider, OIDC_PROVIDER_ID, type OidcProviderDeps } from './provider';

const BASE_PATH = '/api/auth';
/** Routes inside Better Auth, without its base path. */
const LOGIN_ROUTE = '/oidc/login';
const COMPLETE_ROUTE = '/oidc/complete';
export const OIDC_CALLBACK_ROUTE = `/callback/${OIDC_PROVIDER_ID}`;
/** Every `/oidc/*` route, as a pattern of Better Auth. */
export const OIDC_ROUTES = '/oidc/*';

export const OIDC_COMPLETE_PATH = `${BASE_PATH}${COMPLETE_ROUTE}`;
export const OIDC_CALLBACK_PATH = `${BASE_PATH}${OIDC_CALLBACK_ROUTE}`;
/** Full paths of the endpoints of the flow. */
export const OIDC_PATHS = [`${BASE_PATH}${LOGIN_ROUTE}`, OIDC_CALLBACK_PATH, OIDC_COMPLETE_PATH] as const;

const FLOW_COOKIE = 'oidc_flow';
const FLOW_COOKIE_SECONDS = 10 * 60;

/** Content of the signed cookie that ties the end of the flow to the browser that started it. */
const flowSchema = z.object({ client: z.literal('web'), startedAt: z.number() });
type OidcFlow = z.infer<typeof flowSchema>;

function parseFlow(value: string | null | undefined | false): OidcFlow | null {
  if (!value) return null;
  try {
    return flowSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

/** OIDC login on top of Better Auth's callback. `baseUrl` has no trailing slash. */
export function oidcPlugin({ baseUrl, ...deps }: OidcProviderDeps & { baseUrl: string }) {
  const provider = createOidcProvider(deps);
  const { discovery } = deps;

  return {
    id: 'ikrive-oidc',
    init: (context) => ({ context: { socialProviders: [provider, ...context.socialProviders] } }),
    endpoints: {
      oidcLogin: createAuthEndpoint(
        LOGIN_ROUTE,
        { method: 'GET', query: z.object({ client: z.literal('web').default('web') }) },
        async (ctx) => {
          const startedAt = Date.now();
          if (!(await discovery.refresh())) throw ctx.redirect(oidcErrorUrl(baseUrl, 'provider_unavailable'));

          const completeUrl = `${ctx.context.baseURL}${COMPLETE_ROUTE}`;
          const idTokenNonce = generateIdTokenNonce(provider);
          // Better Auth reads the destinations from the body: fixed here, never from the client.
          const { state, codeVerifier } = await generateState(
            { ...ctx, body: { callbackURL: completeUrl, errorCallbackURL: completeUrl } },
            { idTokenNonce },
          );
          const url = await provider.createAuthorizationURL({
            state,
            codeVerifier,
            idTokenNonce,
            redirectURI: `${ctx.context.baseURL}${OIDC_CALLBACK_ROUTE}`,
          });
          const cookie = ctx.context.createAuthCookie(FLOW_COOKIE, { maxAge: FLOW_COOKIE_SECONDS });
          const flow: OidcFlow = { client: ctx.query.client, startedAt };
          await ctx.setSignedCookie(cookie.name, JSON.stringify(flow), ctx.context.secret, cookie.attributes);
          throw ctx.redirect(url.toString());
        },
      ),

      oidcComplete: createAuthEndpoint(
        COMPLETE_ROUTE,
        { method: 'GET', query: z.object({ error: z.unknown().optional() }).optional() },
        async (ctx) => {
          const cookie = ctx.context.createAuthCookie(FLOW_COOKIE);
          const flow = parseFlow(await ctx.getSignedCookie(cookie.name, ctx.context.secret));
          expireCookie(ctx, cookie);
          if (!flow) throw ctx.redirect(oidcErrorUrl(baseUrl, 'flow_expired'));
          const error = ctx.query?.error;
          if (error !== undefined) throw ctx.redirect(oidcErrorUrl(baseUrl, toOidcErrorCode(error)));

          // Only a session created by this flow counts, not one the browser already had.
          const session = await getSessionFromCtx(ctx);
          if (!session || session.session.createdAt.getTime() < flow.startedAt) {
            throw ctx.redirect(oidcErrorUrl(baseUrl, 'flow_expired'));
          }
          throw ctx.redirect(oidcSuccessUrl(baseUrl));
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
