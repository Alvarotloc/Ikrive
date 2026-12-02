/**
 * PKCE (RFC 7636) of the app's OIDC login: the app keeps the verifier and sends the server only its S256
 * challenge, so a code that reaches another app through the `com.ikrive.app://` link cannot be exchanged.
 * `crypto.subtle` needs a secure context: the APK's WebView is `https://localhost`.
 */

/** Base64url without padding (RFC 4648 §5), as RFC 7636 asks for the verifier and the challenge. */
function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A new verifier: 32 random bytes in base64url, 43 characters. */
export function createVerifier(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The S256 challenge of `verifier`: its SHA-256 in base64url. */
export async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}
