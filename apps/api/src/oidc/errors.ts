import type { OidcErrorCode } from '@ikrive/shared';

/** Who started the flow: the web login, the explicit link from Settings or the mobile app. */
export type OidcClient = 'web' | 'link' | 'app';

/** Errors of Better Auth, of `validateUserInfo` and of the provider that have their own code. */
const CODES: Record<string, OidcErrorCode | undefined> = {
  access_denied: 'access_denied',
  signup_disabled: 'signup_disabled',
  account_disabled: 'account_disabled',
  account_not_linked: 'account_not_linked',
  email_not_found: 'email_missing',
  email_not_verified: 'email_not_verified',
  email_does_not_match: 'email_mismatch',
  account_already_linked_to_different_user: 'already_linked',
};

/** Public code of an `error` that came back from the flow; any unknown one is `provider_error`. */
export function toOidcErrorCode(error: unknown): OidcErrorCode {
  if (typeof error !== 'string') return 'provider_error';
  // Also `state_session_mismatch`: the link flow ended with another session, or none.
  if (error.startsWith('state_')) return 'flow_expired';
  return (Object.hasOwn(CODES, error) && CODES[error]) || 'provider_error';
}

/** Page where each flow reports its error, with the code at the end. */
const ERROR_PAGES: Record<OidcClient, string> = {
  web: '/login?oidc_error=',
  link: '/settings?oidc_error=',
  app: '/app-login#error=',
};

/** Where the browser ends: always fixed by the server. `baseUrl` has no trailing slash. */
export const oidcSuccessUrl = (baseUrl: string) => `${baseUrl}/`;
export const oidcLinkedUrl = (baseUrl: string) => `${baseUrl}/settings?oidc=linked`;
/** The code goes in the fragment: the browser never sends it to a server. */
export const oidcAppCodeUrl = (baseUrl: string, code: string) => `${baseUrl}/app-login#code=${code}`;
export const oidcErrorUrl = (baseUrl: string, code: OidcErrorCode, client: OidcClient = 'web') =>
  `${baseUrl}${ERROR_PAGES[client]}${code}`;
