import type { OidcErrorCode } from '@ikrive/shared';

/** Errors of Better Auth, of `validateUserInfo` and of the provider that have their own code. */
const CODES: Record<string, OidcErrorCode | undefined> = {
  access_denied: 'access_denied',
  signup_disabled: 'signup_disabled',
  account_disabled: 'account_disabled',
  account_not_linked: 'account_not_linked',
  email_not_found: 'email_missing',
};

/** Public code of an `error` that came back from the flow; any unknown one is `provider_error`. */
export function toOidcErrorCode(error: unknown): OidcErrorCode {
  if (typeof error !== 'string') return 'provider_error';
  if (error.startsWith('state_')) return 'flow_expired';
  return (Object.hasOwn(CODES, error) && CODES[error]) || 'provider_error';
}

/** Where the browser ends: always fixed by the server. `baseUrl` has no trailing slash. */
export const oidcSuccessUrl = (baseUrl: string) => `${baseUrl}/`;
export const oidcErrorUrl = (baseUrl: string, code: OidcErrorCode) => `${baseUrl}/login?oidc_error=${code}`;
