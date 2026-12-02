import { goTo } from '@/lib/external-navigation';
import { isNativeApp } from '@/lib/platform';
import { getServerUrl } from '@/lib/server';
import { savePendingLogin } from './pending';
import { challengeOf, createVerifier } from './pkce';

/** Where the API starts the OIDC login (`client=web` by default). */
export const OIDC_LOGIN_PATH = '/api/auth/oidc/login';

/**
 * Starts the login with the server's OIDC provider. Web: navigates to the API, which takes the browser to the
 * provider and back with the session cookie. App: keeps a new PKCE verifier as the pending login and opens
 * the API in the system browser with its challenge; the code comes back through `com.ikrive.app://oidc`.
 */
export async function startOidcLogin(): Promise<void> {
  if (!isNativeApp()) {
    goTo(OIDC_LOGIN_PATH);
    return;
  }
  const serverUrl = getServerUrl();
  // The login screen of the app always has a server (`requireServer`): nothing to start without one.
  if (serverUrl === null) return;
  const verifier = createVerifier();
  const query = new URLSearchParams({ client: 'app', code_challenge: await challengeOf(verifier) });
  savePendingLogin(verifier, serverUrl);
  const { openInBrowser } = await import('@/lib/native-browser');
  await openInBrowser(`${serverUrl}${OIDC_LOGIN_PATH}?${query}`);
}
