import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { rejectUnmockedRequest, takeUnmockedRequests } from './unmocked-requests';

// Some modules keep the `fetch` they see on import (better-auth's `createAuthClient`), so a `mockApi`
// stubbed later in a test would never see their requests. Before any app module is imported, install a
// `fetch` that defers to whatever the global `fetch` is at call time. It is assigned directly, not with
// `vi.stubGlobal`, so `vi.unstubAllGlobals()` restores it after each test instead of removing it.
// With no stub in place, the request fails with its method and URL instead of reaching the network.
const deferredFetch: typeof fetch = (input, init) =>
  globalThis.fetch === deferredFetch
    ? rejectUnmockedRequest(
        input instanceof Request ? input : new Request(new URL(input, location.origin), init),
      )
    : globalThis.fetch(input, init);
globalThis.fetch = deferredFetch;

// jsdom does not implement scrolling and logs «Not implemented: Window's scrollTo()» every time the
// router's scroll restoration calls it. Assigned directly for the same reason as `fetch`.
window.scrollTo = () => {};

// Sonner adds a stylesheet to the document when it is imported (97 rules, nearly all of them plain attribute
// selectors). jsdom checks every rule against the element and its ancestors each time something calls
// `getComputedStyle`, as `*ByRole` (is it hidden?) and `user-event` (its `pointer-events`) do for every
// element they look at: with those rules a call costs 3.5 times more, which was half of the time of the
// slowest tests. The app's own CSS is not loaded in tests either, so nothing here depends on it: it is imported
// now, before any test, and its stylesheet removed.
const { toast } = await import('sonner');
for (const style of document.head.querySelectorAll('style')) {
  if (style.textContent.includes('[data-sonner-toaster]')) style.remove();
}
// The first call also parses jsdom's own stylesheet: not in the first test of each file.
getComputedStyle(document.documentElement);

// Imported after the shim: app modules must never see the real `fetch`.
const { default: i18n } = await import('@/i18n');
// `authClient` now sends its requests through `apiFetch`, which reads the global `fetch` on each call; it
// is still imported here, before any test, as a safeguard: should it ever keep the `fetch` it sees on
// import again, it would get the deferred one and not the `mockApi` stub of the first test that loads it.
await import('@/lib/auth-client');
const { setDataSource } = await import('@/lib/data-source');
const { httpDataSource } = await import('@/lib/data-source/http');
const { forgetLocalDataSource } = await import('@/features/mobile/local-mode');

// Component tests always run in Spanish, whatever the machine's locale.
await i18n.changeLanguage('es');

beforeEach(() => {
  // A request left behind by the previous test must not be blamed on this one.
  takeUnmockedRequests();
});

afterEach(async () => {
  cleanup();
  // Sonner keeps its toasts in a module-level store and replays the active ones to every new `Toaster`: a
  // toast of this test would show up again in the next one. Dismissed once the `Toaster` is unmounted.
  toast.dismiss();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Back to Spanish if the test switched the language (the user's settings, a choice in Settings). Here,
  // after `cleanup`: a hook of the test file runs before it, while the app is still mounted and can switch
  // it again. And before clearing `localStorage`, where `languageChanged` remembers the language.
  if (i18n.language !== 'es') await i18n.changeLanguage('es');
  // Back to same-origin mode (no server URL nor token, no local mode flag) for the next test, with the
  // HTTP `DataSource` and without the local database a test may have opened.
  localStorage.clear();
  setDataSource(httpDataSource);
  forgetLocalDataSource();
  const unmocked = takeUnmockedRequests();
  if (unmocked.length > 0) throw new Error(unmocked.join('\n'));
});
