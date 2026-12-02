/**
 * The links that open the native app (`com.ikrive.app://…`, intent filter of `MainActivity`). Loaded only
 * through `import()` when `isNativeApp()` (`AppUrlHandler`): the web never requests this module nor the plugin.
 */

import { App } from '@capacitor/app';

/**
 * Calls `listener` with every link that opens the app while it runs (`appUrlOpen`) and, once, with the one
 * that launched it from cold (`getLaunchUrl`), which `appUrlOpen` does not deliver. Resolves to the function
 * that stops listening. The launch URL stays the same for the life of the activity: whoever handles it must
 * tolerate seeing it again after a reload of the WebView.
 */
export async function onAppUrl(listener: (url: string) => void): Promise<() => Promise<void>> {
  const handle = await App.addListener('appUrlOpen', ({ url }) => listener(url));
  try {
    const launch = await App.getLaunchUrl();
    if (launch?.url) listener(launch.url);
  } catch (error) {
    await handle.remove();
    throw error;
  }
  return () => handle.remove();
}
