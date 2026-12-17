/**
 * The system browser of the native app (Custom Tabs on Android). For the OIDC login (`startOidcLogin`): it
 * shares Chrome's cookies, which the server's flow needs, and the provider may block WebViews. Also for the
 * API docs of the server (`ApiTokensSection`). Loaded only through `import()` when `isNativeApp()`: the web
 * never requests this module nor the plugin.
 */

import { Browser } from '@capacitor/browser';

/** Opens `url` in the system browser, inside the app's task: going back or a `com.ikrive.app://` link closes it. */
export async function openInBrowser(url: string): Promise<void> {
  await Browser.open({ url });
}
