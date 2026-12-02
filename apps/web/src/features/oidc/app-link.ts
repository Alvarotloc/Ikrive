import type { OidcErrorCode } from '@ikrive/shared';
import { toOidcErrorCode } from './error-code';

/**
 * The link that takes an OIDC login back to the app: the custom scheme of the APK (its `appId`, RFC 8252
 * §7.1) and the host `oidc`, with the one-time code or the error code in the query. It never goes through a
 * server.
 */
export const APP_LINK_BASE = 'com.ikrive.app://oidc';

export type AppLinkResult = { code: string } | { error: OidcErrorCode };

/** The one-time codes the server issues (and accepts): base64url, 1 to 256 characters. */
const CODE = /^[A-Za-z0-9_-]{1,256}$/;

/** `com.ikrive.app://oidc?code=…` or `…?error=…`. */
export function appLinkUrl(result: AppLinkResult): string {
  const params = new URLSearchParams('code' in result ? { code: result.code } : { error: result.error });
  return `${APP_LINK_BASE}?${params}`;
}

/** Exactly one parameter: a valid `code` or an `error` (unknown values become `provider_error`). */
function parseParams(params: URLSearchParams): AppLinkResult | null {
  const entries = [...params];
  if (entries.length !== 1) return null;
  const [[name, value]] = entries as [[string, string]];
  if (name === 'code') return CODE.test(value) ? { code: value } : null;
  if (name === 'error') return { error: toOidcErrorCode(value) };
  return null;
}

/**
 * A link the app received (`appUrlOpen` or the launch URL), or `null` for anything that is not exactly
 * `com.ikrive.app://oidc` (or `…/`) without fragment and with one valid `code` or one `error`.
 *
 * It compares the text and does not use `new URL()`: WebViews before Chromium ~130 leave `host` empty for a
 * non-special scheme like this one, and the link would be ignored. The scheme is matched as written (the
 * intent filter of the APK is lowercase), and `:port`, `user@` or a longer host do not match the prefix.
 */
export function parseAppLink(url: string): AppLinkResult | null {
  if (!url.startsWith(APP_LINK_BASE) || url.includes('#')) return null;
  const rest = url.slice(APP_LINK_BASE.length);
  const query = rest.startsWith('?') ? rest.slice(1) : rest.startsWith('/?') ? rest.slice(2) : null;
  if (query === null) return null;
  return parseParams(new URLSearchParams(query));
}

/** The fragment of `/app-login` (`#code=…` or `#error=…`, with or without the `#`), or `null`. */
export function parseAppLoginFragment(hash: string): AppLinkResult | null {
  return parseParams(new URLSearchParams(hash.replace(/^#/, '')));
}
