/**
 * The system browser of the native app (Custom Tabs on Android), for the OIDC login: it shares Chrome's
 * cookies, which the server's flow needs, and the provider may block WebViews. Loaded only through
 * `import()` when `isNativeApp()` (`startOidcLogin`): the web never requests this module nor the plugin.
 */

import { Browser } from '@capacitor/browser';

/** Opens `url` in the system browser, inside the app's task: the `com.ikrive.app://` link closes it. */
export async function openInBrowser(url: string): Promise<void> {
  await Browser.open({ url });
}
