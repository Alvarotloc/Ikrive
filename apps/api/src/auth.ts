import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ikrive/shared';
import { APIError, type BetterAuthOptions, betterAuth, createLogger } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getOAuthState, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { bearer } from 'better-auth/plugins';
import { count, eq } from 'drizzle-orm';
import type { Config } from './config';
import type { Db } from './db/client';
import * as schema from './db/schema';
import { UNEXPECTED_AUTH_ERROR, writeAuthLog } from './lib/logging';
import { OIDC_CALLBACK_ROUTE, OIDC_COMPLETE_PATH, OIDC_ROUTES, oidcPlugin } from './oidc/plugin';
import type { OidcProviderDeps } from './oidc/provider';
import type { OidcTurn } from './oidc/turn';

export type Auth = ReturnType<typeof createAuth>;
type ValidateUserInfo = NonNullable<NonNullable<BetterAuthOptions['user']>['validateUserInfo']>;
export type SessionUser = Auth['$Infer']['Session']['user'];

/**
 * Better Auth endpoints closed with OIDC: they accept tokens, scopes or redirects chosen by the client,
 * or expose the provider's tokens. The only way in is `/oidc/login`.
 */
const DISABLED_SOCIAL_PATHS = [
  '/sign-in/social',
  '/link-social',
  '/unlink-account',
  '/get-access-token',
  '/refresh-token',
  '/account-info',
];

/** Closed always: the app does not use it and it would allow far more password attempts than sign-in. */
const DISABLED_PATHS = ['/verify-password'];

const trimSlashes = (url: string) => url.replace(/\/+$/, '');

/** Better Auth's own logger: what it uses without the `logger` option. */
const betterAuthLogger = createLogger();

const logAuth: NonNullable<NonNullable<BetterAuthOptions['logger']>['log']> = (level, message, ...args) =>
  writeAuthLog(betterAuthLogger[level], message, args);

/**
 * Errors that reach Better Auth's router. Its own handler writes the message of some of them, and then
 * the router writes the rest whole to `console`, not to the logger. An `APIError` is a response: throwing
 * one answers the same 500 without that.
 */
function onAuthError(error: unknown) {
  if (isAPIError(error) && error.status !== 'INTERNAL_SERVER_ERROR') return;
  logAuth('error', UNEXPECTED_AUTH_ERROR, error);
  if (!isAPIError(error)) throw new APIError('INTERNAL_SERVER_ERROR');
}

/** `newUserId`: id of the user that an OIDC callback creates, so that the callback can undo it. */
type OidcDeps = OidcProviderDeps & Partial<Pick<OidcTurn, 'newUserId'>>;

export function createAuth(db: Db, config: Config, oidc: OidcDeps | null = null) {
  const countUsers = () => db.select({ value: count() }).from(schema.user).get()?.value ?? 0;

  const isDisabled = (userId: string) =>
    Boolean(
      db
        .select({ disabledAt: schema.user.disabledAt })
        .from(schema.user)
        .where(eq(schema.user.id, userId))
        .get()?.disabledAt,
    );

  /**
   * Runs before an OIDC login writes anything. The hooks below enforce the same rules, but after the
   * account is linked and with an error that Better Auth does not turn into a redirect. In the explicit
   * link (`/oidc/link`), Better Auth checks the email and the owner of the identity after it.
   */
  const validateUserInfo: ValidateUserInfo = async ({ user, source }, ctx) => {
    if (source.method !== 'oauth') return;
    if (source.action === 'create-user') {
      return config.DISABLE_SIGNUP && countUsers() > 0 ? { error: 'signup_disabled' } : undefined;
    }
    if (user.id && isDisabled(user.id)) return { error: 'account_disabled' };
    // Only the explicit link has it: the link by email of a login comes here as `link-account` too.
    const link = (await getOAuthState())?.link;
    if (!link) return;
    // The browser must still have the session of the user that started the link.
    const session = await getSessionFromCtx(ctx);
    if (session?.user.id !== link.userId) return { error: 'state_session_mismatch' };
    if (user.emailVerified !== true) return { error: 'email_not_verified' };
  };

  return betterAuth({
    appName: 'Ikrive',
    baseURL: config.BASE_URL,
    basePath: '/api/auth',
    secret: config.AUTH_SECRET,
    // The web (BASE_URL, plus Vite in development) and the native clients of TRUSTED_ORIGINS.
    trustedOrigins: [
      config.BASE_URL,
      ...(config.NODE_ENV === 'development' ? ['http://localhost:5173', 'http://localhost:5174'] : []),
      ...config.TRUSTED_ORIGINS,
    ],
    // Native clients authenticate with `Authorization: Bearer <set-auth-token>` instead of the cookie.
    plugins: [bearer(), ...(oidc ? [oidcPlugin({ ...oidc, baseUrl: trimSlashes(config.BASE_URL) })] : [])],
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    user: {
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'user', input: false },
      },
      ...(oidc ? { validateUserInfo } : {}),
    },
    disabledPaths: [...DISABLED_PATHS, ...(oidc ? DISABLED_SOCIAL_PATHS : [])],
    logger: { log: logAuth },
    onAPIError: {
      ...(oidc ? { errorURL: `${trimSlashes(config.BASE_URL)}${OIDC_COMPLETE_PATH}` } : {}),
      onError: onAuthError,
    },
    rateLimit: {
      enabled: config.NODE_ENV === 'production',
      // Better Auth does not see the client IP without a proxy and would count everybody together:
      // the bridge (`plugins/auth.ts`) limits these endpoints by the IP of the request instead.
      ...(oidc
        ? { customRules: { [OIDC_ROUTES]: false as const, [OIDC_CALLBACK_ROUTE]: false as const } }
        : {}),
    },
    // Better Auth skips the origin (CSRF) check under NODE_ENV=test unless this is set: keep the
    // production behaviour everywhere so the tests check it too.
    advanced: { disableOriginCheck: false },
    databaseHooks: {
      user: {
        create: {
          // The first account becomes the instance admin. Later sign-ups can be disabled.
          before: async (data) => {
            const existing = countUsers();
            if (existing > 0 && config.DISABLE_SIGNUP) {
              throw new APIError('FORBIDDEN', { message: 'Sign-up is disabled on this instance' });
            }
            const id = oidc?.newUserId?.();
            return { data: { ...data, ...(id ? { id } : {}), role: existing === 0 ? 'admin' : 'user' } };
          },
          after: async (created) => {
            db.insert(schema.userSettings).values({ userId: created.id }).onConflictDoNothing().run();
          },
        },
      },
      session: {
        create: {
          // A disabled account cannot sign in. Its sessions were deleted when it was disabled.
          before: async (session) => {
            if (isDisabled(session.userId))
              throw new APIError('FORBIDDEN', { message: 'This account is disabled' });
          },
        },
      },
    },
  });
}
