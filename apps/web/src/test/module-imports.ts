import { beforeEach, vi } from 'vitest';

/**
 * Whether the code under test imported a mocked module during the current test, e.g. that the web never
 * loads a `lib/native-*` module (the app reaches them only through `import()`, and only in the native app).
 *
 * The module runner keeps a mocked module in its cache for the whole file, so a flag set by the
 * `vi.mock` factory would stay true after the first test that imports the module, and a «never loads it»
 * test would only pass when it runs first. Before each test this resets the flag and registers the mock
 * again with `vi.doMock`: Vitest drops the cached module, so the next `import()` runs `factory` again.
 *
 * Keep the hoisted `vi.mock(path, …)` in the test file too, so the module is mocked from the start. `path`
 * is resolved from this file: give it with the `@/` alias, e.g. `trackImports('@/lib/native-camera', …)`.
 */
export function trackImports(path: string, factory: () => object): { readonly loaded: boolean } {
  const state = { loaded: false };
  beforeEach(() => {
    state.loaded = false;
    vi.doMock(path, () => {
      state.loaded = true;
      return factory();
    });
  });
  return state;
}
