import { z } from 'zod';

/** Limits of a password, in characters: the ones the API enforces and the web checks before sending it. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * What a visitor can know about the login before signing in (`GET /api/public/auth-config`):
 * the name of the OIDC provider, or `null` when OIDC is off or not available right now, and whether the
 * server can mail a link to reset the password (not in the response of an older server).
 */
export const authConfigSchema = z.object({
  oidc: z.object({ name: z.string() }).nullable(),
  passwordReset: z.boolean().default(false),
});
export type AuthConfig = z.infer<typeof authConfigSchema>;

/**
 * Codes of a failed OIDC flow: `/login?oidc_error=<code>` (web), `/settings?oidc_error=<code>` (link)
 * and `/app-login#error=<code>` (app).
 */
export const OIDC_ERROR_CODES = [
  'access_denied',
  'signup_disabled',
  'account_disabled',
  'account_not_linked',
  'email_missing',
  'email_not_verified',
  'email_mismatch',
  'already_linked',
  'flow_expired',
  'provider_unavailable',
  'provider_error',
] as const;
export type OidcErrorCode = (typeof OIDC_ERROR_CODES)[number];
