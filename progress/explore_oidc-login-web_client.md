# Ikrive client side as it is today: what the OIDC login, Settings linking and `/app-login` work (#92) builds on

> Informe del agente Explore (solo lectura), guardado por el leader. El contrato del servidor está en `progress/explore_oidc-login-web_api.md`.

There is no OIDC code anywhere in `apps/web/src`. The API side (#91, #108, #100) is done, and its HTTP contract for #92 is in `specs/oidc-link-app-api/design.md:97-136`. The Android app has no custom-scheme intent filter and no browser plugin. The SPA never calls a public config endpoint.

## 0. Server contract #92 consumes (already merged)
- **Shared schemas** in `packages/shared/src/schemas/auth.ts`:
  - `authConfigSchema` = `{ oidc: { name } | null }`, served by `GET /api/public/auth-config` (lines 3-8).
  - `OIDC_ERROR_CODES`, 11 codes, plus the type `OidcErrorCode` (lines 14-27).
- **Endpoints** in `apps/api/src/oidc/plugin.ts`:
  - `GET /api/auth/oidc/login?client=web|app&code_challenge=` (lines 165-174). The app's challenge must be exactly 43 base64url characters, S256 (line 42).
  - `POST /api/auth/oidc/link` (lines 176-199): cookie only. A request with an `Authorization` header gets 400 `COOKIE_SESSION_REQUIRED`. It returns `{url}`.
  - `GET /oidc/complete` (lines 201-233).
  - `POST /api/auth/oidc/exchange {code, codeVerifier}` (lines 235-258): returns `{user:{id}}` plus the `set-auth-token` header. The app's code is valid for 2 minutes and only once (line 44).
- **Landing pages** in `apps/api/src/oidc/errors.ts:27-39`:
  - web: success `/`, error `/login?oidc_error=<code>`
  - link: success `/settings?oidc=linked`, error `/settings?oidc_error=<code>`
  - app: success `/app-login#code=<code>`, error `/app-login#error=<code>`
  - with no flow cookie: `/login?oidc_error=flow_expired`
- **Linked status:** `GET /api/auth/list-accounts`. Any `providerId: 'oidc'` means linked. Linking again is valid (design.md:12).
- **What the design asks the UI to do** (design.md:132-136):
  - Settings linking is web-only.
  - `/app-login` reads the fragment, strips it from history, needs **one tap** to open the custom scheme, and shows the "if you didn't start this, close" warning.
  - The app generates the verifier, stores it so it survives process death, opens the login URL in the **system browser**, and exchanges with `authClient.$fetch('/oidc/exchange')`.
  - Flows start by navigation (`location.assign`), not `fetch` or `<form>`: Helmet's default CSP has `form-action` (`apps/api/src/app.ts:101-106`).
- **Per-code user messages** are in the table at design.md:116-130. `account_not_linked` must say "sign in with your password and link it in Settings, on the web".
- **SPA fallback:** any GET outside `/api` returns `index.html` (`apps/api/src/app.ts:303-309`). A new `/app-login` client route needs no server change.

## 1. Login page
- **Route:** `apps/web/src/routes/login.tsx`, `createFileRoute('/login')` (lines 22-29).
  - `beforeLoad` calls `requireServer()` (local mode goes to `/`, native app without a server goes to `/welcome`, `features/mobile/require-server.ts:12-15`).
  - It then redirects to `/` if `meQuery` returns a user (line 25). `errorComponent: RouteErrorScreen`.
  - There is no `validateSearch`. The only route that uses one is `routes/_app/vehicles/index.tsx:16` (zod with `.catch`), the pattern to follow for `?oidc_error=`.
- **Form:** `LoginPage` (lines 31-78) uses react-hook-form with `zodResolver` (`loginSchema`, line 19).
  - Fields are wrapped in `FormField` (`@/components/form-field`) with `Input` (`@/components/ui/input`).
  - The submit `Button` is disabled while `isSubmitting`. A "no account / register" `Link` and `<ServerLink />` sit at the bottom (line 74).
- **Sign-in:** `authClient.signIn.email(values)` (line 40).
  - On error: `setError(t(signInErrorKey(error)))`. `features/auth/sign-in-error.ts:5-9` maps 403 to `auth.accountDisabled`, anything else to `auth.invalidCredentials`.
  - On success: `startSession(queryClient)` (`features/auth/start-session.ts:10-13` clears the whole cache and fetches `meQuery`), then `navigate({to:'/'})`.
- **Error display:** a local `useState`, rendered as `<p className="text-sm text-destructive" role="alert">` (lines 60-64). The same markup is in `register.tsx:61-65` and `server.tsx:59-63`. There is no shared Alert component.
- **Components you can reuse:**
  - `AuthLayout` (`features/auth/auth-layout.tsx:12-50`, props title/subtitle/children). Used by login, register, `/server` and `/welcome`, so it fits a public `/app-login` too.
  - `Button` variants: default, accent, outline, ghost, destructive. Sizes: default, sm, icon. `asChild` is supported (`components/ui/button.tsx`).
  - `Warning`, a highlighted non-blocking notice (`components/warning.tsx`).
  - Card, Dialog/AlertDialog, Badge, InfoPopover, CheckItem, Brand.
  - **There is no Separator/Divider component** ("or" line). Icons come from `lucide-react`.
- **Register:** `routes/register.tsx` mirrors login and uses `authClient.signUp.email`.
- **Tests:** `features/auth/login-page.test.tsx`.
  - `renderLogin` uses `mockApi` with `GET /me` 401 and `POST /auth/sign-in/email`, then `renderApp('/login')`.
  - A native case uses `vi.stubEnv('MODE','native')` + `setServerMode(...)` (lines 119-131).
  - The account-switch test is at lines 190-245.
  - Any new request the login makes (auth-config) has to be declared in these tests, or they fail as unmocked.

## 2. `authClient`, base URL and native detection
- **`apps/web/src/lib/auth-client.ts:10-21`:** `createAuthClient` from `better-auth/react` (better-auth 1.7.7), `basePath: '/api/auth'`, **no plugins**.
  - `customFetchImpl` sends everything through `apiFetch(pathOf(input), init)`.
  - `onSuccess` stores the `set-auth-token` header with `setSessionToken` only when `isServerMode()`. So `authClient.$fetch('/oidc/exchange', ...)` would store the token automatically.
  - Tests: `lib/auth-client.test.tsx`.
- **`apps/web/src/lib/server.ts`** (web-api-base-url):
  - localStorage keys `ikrive.serverUrl` and `ikrive.sessionToken` (lines 60-61).
  - `getServerUrl` / `setServerUrl` (line 74; changing it drops the token).
  - `normalizeServerUrl` (line 93), `getSessionToken` / `setSessionToken` (lines 110-117), `isServerMode` (line 119), `apiUrl(path)` (line 122).
  - `apiFetch` (lines 132-139): same origin uses `credentials:'include'`. Server mode uses `${serverUrl}${path}` with `credentials:'omit'` and `Authorization: Bearer`.
  - **The bearer token lives in WebView localStorage.** There is no secure storage, and localStorage survives process death, so it is a natural place for the pending PKCE verifier.
- **Native vs web:** `lib/platform.ts` `isNativeApp()` is `import.meta.env.MODE === 'native'`. It is a build flag (`build:native` runs `vite build --mode native --outDir dist-native`, `apps/web/package.json:9`), and tests switch it with `vi.stubEnv('MODE','native')`.
- **Mode:**
  - `lib/app-mode.ts`: `MODE_KEY='ikrive.mode'`; `isLocalMode()` = native AND the stored value is `'local'`.
  - "Mi servidor" = native + `getServerUrl() !== null`. Web = same origin (no server URL).
  - Mode switches: `features/mobile/use-change-server.ts`, and `useEnterLocalMode` / `useLeaveLocalMode` in `features/mobile/local-mode.ts:61-84`.
- **Logout:** `features/auth/use-logout.ts` calls `authClient.signOut()`, clears the token in `finally`, then `queryClient.clear()` and navigates to `/login`.

## 3. Mobile
- **Layout of `apps/mobile`:**
  - `capacitor.config.json`, `package.json`, `scripts/` (`android-version.mjs`, `check-web-dir.mjs`), `test/*.test.mjs` (node:test) and `android/`.
- **`capacitor.config.json`:**
  - `appId: "com.ikrive.app"`, `webDir: "../web/dist-native"`, `server.androidScheme: "https"` (the app origin is `https://localhost`), `android.allowMixedContent: true`.
  - There is no `plugins` block. CapacitorHttp must stay off: `test/config.test.mjs:37-39`.
- **AndroidManifest** (`android/app/src/main/AndroidManifest.xml`):
  - `MainActivity` has `launchMode="singleTask"` and `exported="true"`.
  - **Its only intent filter is MAIN/LAUNCHER (lines 24-27). There is no VIEW/BROWSABLE custom-scheme filter.**
  - Also present: `usesCleartextTraffic="true"`, a FileProvider, INTERNET, CAMERA, SCHEDULE_EXACT_ALARM removed, and an IMAGE_CAPTURE `<queries>`.
  - `res/values/strings.xml` already has `custom_url_scheme = com.ikrive.app` (the Capacitor template default), but nothing uses it.
- **Native Java code:**
  - `MainActivity.java` registers the local `CameraPermissionPlugin`.
  - There is no handling of deep links / incoming intents.
  - `config.test.mjs` asserts things about the manifest with regexes (lines 22-28, 60-80). A new intent filter would get a test there too.
- **Installed plugins** (`apps/mobile/package.json`; versions must equal `apps/web/package.json`, enforced at `config.test.mjs:41-58`):
  - @capacitor/core 8.6.0, @capacitor/android 8.6.0, @capacitor/app 8.1.2, @capacitor/filesystem, @capacitor/share, @capacitor/local-notifications, @capacitor-community/sqlite, @capacitor-community/file-opener, @ebarooni/capacitor-calendar.
  - **There is no `@capacitor/browser` (Custom Tabs) and no in-app browser.**
- **`@capacitor/app` usage today:**
  - `lib/native-back-button.ts` listens to `backButton` and exposes `minimizeApp`.
  - `lib/native-app-state.ts` listens to `resume`.
  - **Nothing uses `appUrlOpen` or `getLaunchUrl`.**
- **Choosing the server ("Mi servidor"):**
  - `/welcome` (`routes/welcome.tsx`, tiles for server or local) leads to `/server` (`routes/server.tsx`). Both are guarded by `requireNative`.
  - On `/server`, `checkServer` (`features/mobile/check-server.ts:31-50`) calls `fetch(url + '/api/health')` directly (not `apiFetch`, so the token never leaks to another server) and validates it with `healthSchema`.
  - `useChangeServer` then runs `setServerUrl`, `setLocalMode(false)`, `setDataSource(httpDataSource)`, `queryClient.clear()` and navigates to `/login`.
  - `ServerLink` (`features/mobile/server-link.tsx`) shows "Servidor: host · Cambiar servidor" on the login page, native only.
  - `RouteErrorScreen` (`features/pwa/route-error.tsx:33`) also offers "change server".
- **Closest pattern to a deep link** (native-notification-open-link, #62):
  - `features/notifications/notification-tap-handler.tsx` is mounted in `routes/__root.tsx:18` when `isNativeApp()`, so it also runs on the login screen.
  - Its `useEffect` does `await import('@/lib/native-notifications')`, then `onNotificationTap(listener)`, then keeps the remove function and stops it on unmount. It handles StrictMode double-mount with an `active` flag, and swallows errors as best effort.
  - The tap payload is validated with `parseNotificationTapData` (`unknown` in, parsed out). Navigation uses `navigate({ href })`.
  - The plugin delivers the cold-start tap on the first listener (`lib/native-notifications.ts:82-92`).
  - `BackButtonHandler` (`features/mobile/back-button-handler.tsx`) uses the same structure. An `AppUrlOpenHandler` would follow this template.
- **Native-only module rule** (`apps/web/src/features/pwa/config.ts:29-44`):
  - `NATIVE_ONLY_MODULES` = `/\/src\/lib\/native-(files|export|calendar|notifications|sqlite|storage|back-button|app-state|camera)\.ts$/` plus `/node_modules/(@capacitor|@capacitor-community|@ebarooni)/`.
  - A new `lib/native-<x>.ts` must be **added to that alternation by hand**, and it may only be imported via `import()` after `isNativeApp()`.
  - `features/pwa/native-only.test.ts` enforces this. It reads `lib/native-*.ts` from disk (lines 18-20) and every dependency of `apps/mobile/package.json` (lines 27-29), and fails on any static import from web code (lines 151-163).
  - A new `@capacitor/*` package is already covered by the node_modules regex, but it must be added to both package.json files with the same version.
- **Docs:** `docs/mobile.md`, "Conectar con tu servidor" at line 18 (also covers CORS and `TRUSTED_ORIGINS` with `https://localhost`). It is checked by `apps/mobile/test/docs.test.mjs`.

## 4. Settings page
- **Route:** `apps/web/src/routes/_app/settings.tsx`, `createFileRoute('/_app/settings')`.
  - The loader preloads `settingsQuery`, plus `notificationChannelsQuery` and `calendarFeedQuery` when not in local mode (lines 41-50).
- **Section order** (lines 78-231), inside `<div className="reveal grid gap-8">` after `PageHeader`:
  1. Preferences card (form)
  2. `NotificationChannelsSection` in `<Suspense>`, not in local mode
  3. `DeviceNotificationsSection`, native only
  4. `CalendarFeedSection` in `<Suspense>`, not in local mode
  5. Appearance card
  6. `DataPortabilitySection`
  7. CSV import card
- **How a section is built** (`features/calendar-feed/calendar-feed-section.tsx` is the cleanest example):
  - It lives in `features/<domain>/` with a `queries.ts` (`queryOptions` + mutations through `dataSource()`) and a `*-section.tsx`.
  - Markup: `Card > CardHeader(CardTitle, CardDescription) > CardContent`, using `useSuspenseQuery`.
  - Mutations follow `toast.success` / `toast.error(t('common.error'))` (sonner), with an AlertDialog for confirmations (lines 132-153).
  - Tests sit next to it (`calendar-feed-section.test.tsx`).
  - Other examples: `features/notification-channels/channels-section.tsx`, `features/data-portability/data-section.tsx` (uses `isLocalMode` / `isServerMode`).
- **Where account linking fits:** a new `features/<x>/account-link-section.tsx`, rendered only on the web, since design.md:132 says "En la app no hay botón". The condition would be `!isNativeApp()`, or `!isServerMode() && !isLocalMode()`, and only when auth-config has `oidc`. A natural place is right after Preferences or before Appearance.
- **Reading `?oidc=linked` / `?oidc_error=` on return** would need a `validateSearch` on `/_app/settings`. None exists today.
- **Data-source rule:** `queries.ts` files must go through `dataSource()`, never import `lib/api-client` (`lib/data-source/no-direct-api.test.ts`, which also checks `lib/client-config.ts`).
  - A new `DataSource` method would need implementations in `lib/data-source/types.ts`, `http.ts` and `local/index.ts`.
  - Calling `authClient` from `queries.ts` is not forbidden by that test (it only checks `api-client`).
- **Gotcha:** the `renderApp` warm-up renders `/settings` with a fixed set of mocked routes (`apps/web/src/test/render-app.tsx:194-201`). Any new request on Settings (auth-config, list-accounts) must be added there, and in `features/settings/settings-page.test.tsx:32-47`, or import fails with "Unmocked request".

## 5. Public config fetching
- **Nothing in the SPA calls `/api/public/auth-config` today.**
- The only config query is `clientConfigQuery` (`lib/client-config.ts`: `queryKeys.config`, `staleTime: Infinity`, `dataSource().config()`).
  - The HTTP side calls `GET /api/config`, which **requires a session** (`lib/data-source/http.ts:65`). Local mode returns `LOCAL_CLIENT_CONFIG` (`local/index.ts:59`).
  - Its schema `clientConfigSchema` (`maxUploadMb`, `localBaseUrl`) is at `packages/shared/src/schemas/common.ts:47-53`.
  - It is used in `features/reports/report-shares-section.tsx:56` and `features/attachments/use-attachment-upload.ts`.
- There is no "registration open" flag. `DISABLE_SIGNUP` is not exposed to the SPA.
- **Things the auth-config query must handle:**
  - A 404 from an older server means no OIDC (design.md:101).
  - In local mode there is no server: show no button.
  - In server mode, `apiFetch` sends the call to the remote server.
  - Query keys live in `lib/query-keys.ts`.

## 6. i18n
- **Files:** `apps/web/src/i18n/locales/es.json` and `en.json`.
  - `i18n/index.ts` sets `fallbackLng: 'es'` and `escapeValue: false`.
  - Top-level namespaces include `auth`, `settings`, `mobile`, `common`, `pwa`, `notificationChannels`, `calendarFeed`, `dataPortability`, and others.
- **Naming conventions:**
  - Keys are camelCase, nested by feature (`auth.invalidCredentials`, `auth.accountDisabled`, `mobile.server.unreachable`, `mobile.serverLink.label`).
  - Interpolation uses `{{x}}`, and plurals use `_one` / `_other`.
  - Spanish uses «» quotes; English must not (test).
  - Per-enum label maps exist, e.g. `notificationChannels.types.<type>`. An `auth.oidcErrors.<code>` map for `OIDC_ERROR_CODES` would fit.
- **Parity tests** in `i18n/locales.test.ts`:
  - The flattened key sets of es and en must be equal (lines 29-31).
  - Some enums must have non-empty labels in both locales (pattern at lines 71-78). A loop over `OIDC_ERROR_CODES` would be added the same way.
  - en must not contain «» (line 115).
- Tests run in Spanish (`test/setup.ts:47`, `setup-unit.ts`).

## 7. Testing
- **Vitest** (`apps/web/vitest.config.ts`) has two projects:
  - `unit`: node, `src/**/*.test.ts`, setup in `setup-unit.ts`.
  - `dom`: jsdom, `src/**/*.test.tsx`, setup in `setup.ts`.
- **`src/test/setup.ts`:**
  - Installs a deferred `fetch` that rejects unmocked requests and fails the test in `afterEach` (`unmocked-requests.ts`).
  - After each test it clears `localStorage` (so modes reset), resets the HTTP DataSource and runs `vi.unstubAllGlobals` / `restoreAllMocks`.
- **Helpers in `src/test/render.tsx`:**
  - `createTestQueryClient`, `renderWithProviders` (returns `user` from userEvent).
  - `mockApi(routes)`: keys look like `'METHOD /path'`, relative to `/api`, e.g. `'GET /public/auth-config'`, `'POST /auth/oidc/exchange'`, `'GET /auth/list-accounts'`. Errors are returned as problem+json. It works for server-mode URLs too, and returns the `vi.fn` so you can inspect requests.
  - `mockMediaQuery`, `setServerMode(url, token?)`, `mockObjectUrls`.
- **`src/test/render-app.tsx`:** `renderApp(path)` renders the whole real route tree on a memory history and returns `router`.
- **There is no msw.** Testing Library: react 16, user-event 14, jest-dom 7.
- **Mocking the native side:**
  - Native platform: `vi.stubEnv('MODE','native')` + `vi.unstubAllEnvs()` (`login-page.test.tsx:115-121`, `platform.test.ts`).
  - Native modules: `vi.mock('@/lib/native-notifications', () => native)` with `vi.hoisted` spies (`login-page.test.tsx:68-74`, `settings-page.test.tsx:12-27`).
  - Capacitor plugins: `vi.mock('@capacitor/app', () => ({ App: plugin }))`, capturing the `addListener` callback to fire events (`lib/native-back-button.test.ts:4-30`). The same approach works for `appUrlOpen`.
  - jsdom: `location.assign` would need stubbing; nothing does this today.
- **E2E** (`e2e`):
  - Playwright (`playwright.config.ts`): projects `setup` (`tests/auth.setup.ts` registers the admin and saves storageState), `chromium` and `data-portability`. Locale es-ES, service workers blocked.
  - `server.mjs` runs the production `apps/api/dist` + `apps/web/dist` on a fresh DATA_DIR with fixed env and **no OIDC variables and no fake IdP**.
  - Also: `tests/fixtures.ts` (`t()` reads the locale), and a vitest guard `e2e/no-fixed-waits.test.ts`.
  - A fake IdP exists only in API tests: `apps/api/test/oidc-provider.ts` (`createFakeIdp`, `createOidcApp`, `CookieJar`), used by `oidc-flow`, `oidc-link`, `oidc-app` and related `.test.ts` files.
- **Mobile:** `node --test` over `apps/mobile/test/*.test.mjs` (config, docs, CI and release workflows). There are no device or e2e tests.

## 8. Docs
- **`docs/self-hosting.md`** (Spanish):
  - Sections: Instalación con docker compose (line 7), Variables de entorno (line 52), Copias de seguridad (line 79), Exposición a internet (line 121) with Proxy inverso con HTTPS (line 135), Lanzar los jobs a mano (line 160).
  - The env table already has `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID` (with `redirect_uri = BASE_URL + /api/auth/callback/oidc`), `OIDC_CLIENT_SECRET` and `OIDC_PROVIDER_NAME` (lines 62-65).
  - Lines 127-128 list the OIDC routes and `/api/public/auth-config`, and the proxy access-log caveat.
  - Still missing, required by #92's acceptance: a provider example, and the warning about IdPs that recycle email addresses.
- **`apps/api/test/config-docs.test.ts`** fails if any `ENV_VARIABLES` from `apps/api/src/config.ts` lacks a `` | `KEY` | `` row.
- **`.env.example`** lines 18-23 cover OIDC.
- **`docs/mobile.md`** is the Android guide, checked by `apps/mobile/test/docs.test.mjs`.
- **README:** `README.md` / `README.es.md` (Install with Docker at line 36; roadmap at line 83 mentions OIDC for v0.4.0). Also `docs/PLAN.md:256`.

## Gaps #92 has to fill on the client
- `/app-login` route (public, web build).
- OIDC button on `/login`, plus `oidc_error` search handling.
- auth-config query.
- Settings linking section (web only), plus list-accounts.
- PKCE verifier generation and storage (localStorage, like `ikrive.*`), cleared after the exchange even on failure.
- A system-browser opener: either add `@capacitor/browser` or rely on Capacitor opening external navigations in the system browser.
- An `appUrlOpen` handler (new `lib/native-*.ts` added to `NATIVE_ONLY_MODULES`, mounted in `__root.tsx` like `NotificationTapHandler`).
- An Android VIEW/BROWSABLE intent filter for the custom scheme, plus a `config.test.mjs` assertion.
- i18n for every `OIDC_ERROR_CODES` code.
- Docs.
