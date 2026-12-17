import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, getConfig, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { routeTree } from '@/routeTree.gen';
import { createTestQueryClient, mockApi, mockMediaQuery, renderWithProviders } from './render';
import { takeUnmockedRequests } from './unmocked-requests';

interface RenderAppOptions {
  queryClient?: ReturnType<typeof createTestQueryClient>;
}

/** The router of the app on `path`, as `main.tsx` creates it but with its history in memory. */
function createTestRouter(path: string, queryClient: ReturnType<typeof createTestQueryClient>) {
  return createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

// The first boot of the app, in this module and not in the first test of each file, which paid for it out of
// its 5 s timeout.
//
// The router imports each page lazily (`autoCodeSplitting`). They are all imported here, while the test file is
// being imported, and stay loaded in the route tree: transforming and evaluating them (recharts alone is
// most of it) takes half a second on an idle machine and over 1.5 s on a busy one.
const router = createTestRouter('/', createTestQueryClient());
await Promise.all(Object.values(router.routesById).map((route) => router.loadRouteChunk(route)));

/**
 * Renders the whole app (the real route tree, with its guards and loaders) at `path`, inside the providers
 * of `renderWithProviders`, and resolves once the router has rendered the first page it lands on (after
 * its guards and redirects). Declare the API routes with `mockApi` before calling it.
 *
 * Booting the app is the most expensive step of a test. Inside a `findBy*` it counts against its 1 s timeout
 * and, on a loaded machine (`pnpm -r test` runs three suites at once), runs out. So the first page is awaited
 * here: later queries only wait for what the test itself does. What only the first boot pays for (importing
 * the pages, compiling the layout…) was already done when this module was imported.
 *
 * It never resolves if the first navigation never ends (a loader held in flight on purpose): render with
 * `renderWithProviders` and a router of your own for that.
 */
export async function renderApp(
  path: string,
  { queryClient = createTestQueryClient() }: RenderAppOptions = {},
) {
  const router = createTestRouter(path, queryClient);
  const rendered = new Promise<void>((resolve) => {
    const unsubscribe = router.subscribe('onRendered', () => {
      unsubscribe();
      resolve();
    });
  });
  const result = renderWithProviders(<RouterProvider router={router} />, { queryClient });
  // Waited like a `findBy*` waits (outside `act`, so React renders as it would in the app), without its timeout.
  await getConfig().asyncWrapper(() => rendered);
  return { router, ...result };
}

// Then the app is rendered once, on a page with the usual pieces (forms, selects, formatted dates), so it is
// here that V8 compiles React, the layout and the role queries, and that ICU loads the first formatters.
// Nothing of it is left for the tests: no DOM, stubs, `localStorage` nor query cache.
mockMediaQuery(true);
mockApi({
  'GET /me': { body: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' } },
  'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
  'GET /settings': { body: DEFAULT_USER_SETTINGS },
  'GET /notification-channels': { body: [] },
  'GET /settings/calendar-feed': { body: { enabled: false, createdAt: null } },
  'GET /me/api-tokens': { body: [] },
  'GET /public/auth-config': { body: { oidc: null } },
  'GET /auth/list-accounts': { body: [{ providerId: 'credential' }] },
});
await renderApp('/settings');
await screen.findAllByRole('button', { name: /./ });
cleanup();
vi.unstubAllGlobals();
localStorage.clear();
const unmocked = takeUnmockedRequests();
if (unmocked.length > 0) throw new Error(unmocked.join('\n'));
