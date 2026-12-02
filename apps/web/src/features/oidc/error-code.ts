import { OIDC_ERROR_CODES, type OidcErrorCode } from '@ikrive/shared';

const isOidcErrorCode = (value: unknown): value is OidcErrorCode =>
  (OIDC_ERROR_CODES as readonly unknown[]).includes(value);

/**
 * The code of a failed OIDC flow as it reaches the client (`?oidc_error=`, `#error=`, the app link). Anyone
 * can craft those links: anything that is not one of `OIDC_ERROR_CODES` is `provider_error`.
 */
export function toOidcErrorCode(value: unknown): OidcErrorCode {
  return isOidcErrorCode(value) ? value : 'provider_error';
}

/**
 * The code of a failed `POST /api/auth/oidc/exchange` (`status` 0 when it never reached the server): a 403
 * without `code` comes from the hook of disabled accounts, a 400 `INVALID_CODE` is a code that expired, was
 * used or belongs to another verifier (start again); anything else (untrusted origin, rate limit,
 * validation, network) is `provider_error`.
 */
export function exchangeErrorCode(error: { status: number; code?: string }): OidcErrorCode {
  if (error.status === 403 && !error.code) return 'account_disabled';
  if (error.status === 400 && error.code === 'INVALID_CODE') return 'flow_expired';
  return 'provider_error';
}
