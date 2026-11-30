import { z } from 'zod';

/**
 * What a visitor can know about the login before signing in (`GET /api/public/auth-config`):
 * the name of the OIDC provider, or `null` when OIDC is off or not available right now.
 */
export const authConfigSchema = z.object({ oidc: z.object({ name: z.string() }).nullable() });
export type AuthConfig = z.infer<typeof authConfigSchema>;

/** Codes of `/login?oidc_error=<code>` after a failed OIDC login. */
export const OIDC_ERROR_CODES = [
  'access_denied',
  'signup_disabled',
  'account_disabled',
  'account_not_linked',
  'email_missing',
  'flow_expired',
  'provider_unavailable',
  'provider_error',
] as const;
export type OidcErrorCode = (typeof OIDC_ERROR_CODES)[number];
