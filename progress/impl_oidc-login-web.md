# Implementación — oidc-login-web (#92)

Rama `feat/oidc-login-web`, sin commits. T1–T19 marcadas en `specs/oidc-login-web/tasks.md`. La API (`apps/api/src`) no se ha tocado: solo su test de docs (T17).

## Cambios por archivo

### `apps/web` (nuevos)
- `src/features/oidc/pkce.ts`: `createVerifier()` (32 bytes, base64url, 43 caracteres) y `challengeOf()` (SHA-256 S256).
- `src/features/oidc/pending.ts`: `PENDING_KEY = 'ikrive.oidcPending'`, `PENDING_TTL_MS = 600_000`, `savePendingLogin()` y `takePendingLogin()`, que lee y borra siempre y devuelve el verifier solo si sigue vigente y es de ese servidor. Un JSON corrupto cuenta como ausente.
- `src/features/oidc/error-code.ts`: `toOidcErrorCode()` y `exchangeErrorCode()` (D5).
- `src/features/oidc/app-link.ts`: `APP_LINK_BASE`, `appLinkUrl()`, `parseAppLink()` (D4) y `parseAppLoginFragment()`.
- `src/features/oidc/queries.ts`: `authConfigQuery` (`staleTime: 0`), `oidcLinkedQuery` y `useStartOidcLink()`.
- `src/features/oidc/start-login.ts`: `startOidcLogin()`. En la web hace `goTo('/api/auth/oidc/login')`. En la app guarda el verifier y abre `openInBrowser(<servidor>/api/auth/oidc/login?client=app&code_challenge=…)`.
- `src/features/oidc/oidc-login-button.tsx`: separador «o» y botón `outline` «Entrar con <name>» con `KeyRound`. Usa `useQuery`, así que no suspende.
- `src/features/oidc/app-url-handler.tsx`: `AppUrlHandler`, con el mismo patrón que `NotificationTapHandler`. Hace el canje con `authClient.$fetch('/oidc/exchange')`, después `startSession` y navega a `/`. Si algo falla, va a `/login?oidc_error=`.
- `src/features/oidc/account-link-section.tsx`: tarjeta de vinculación (D6) con un `Badge` «Vinculada» / «Sin vincular» y el botón «Vincular con <name>» / «Volver a vincular».
- `src/lib/external-navigation.ts` (`goTo`), `src/lib/native-browser.ts` (`openInBrowser` → `Browser.open`) y `src/lib/native-app-url.ts` (`onAppUrl`: `appUrlOpen` y después `getLaunchUrl` una vez; si `getLaunchUrl` falla, quita el listener).
- `src/routes/app-login.tsx`: ruta pública (D9).
- Tests: `features/oidc/{pkce,pending,error-code,app-link}.test.ts`, `features/oidc/{queries,app-login-page,app-url-handler,account-link-section}.test.tsx` y `lib/{native-browser,native-app-url}.test.ts`.

### `apps/web` (modificados)
- `src/lib/data-source/types.ts`, `http.ts` y `local/index.ts`: grupo `oidc` (D10). En local, `config` devuelve `{ oidc: null }` y `linked`/`startLink` usan `reject`.
- `src/lib/query-keys.ts`: `authConfig` y `oidcLinked`.
- `src/routes/login.tsx`: `validateSearch` con `oidc_error`, el mensaje en el `role="alert"`, la limpieza con `replace` (D8) y `<OidcLoginButton />` antes de «¿No tienes cuenta?».
- `src/routes/_app/settings.tsx`: `validateSearch` (`oidc`, `oidc_error`), el hook `useOidcLinkResult` (toast, invalidar `oidcLinked`, limpiar con `replace`) y `{!isNativeApp() && <AccountLinkSection />}` tras «Preferencias».
- `src/routes/__root.tsx`: `{isNativeApp() && <AppUrlHandler />}`.
- `src/features/pwa/config.ts`: `browser|app-url` en `NATIVE_ONLY_MODULES`.
- `src/routeTree.gen.ts`: regenerado por el plugin del router (ruta `/app-login`).
- `src/i18n/locales/{es,en}.json`: `auth.oidc.*`, `auth.oidcErrors.<11 códigos>`, `appLogin.*` y `settings.oidc.*`. Formateado con Biome.
- `src/i18n/locales.test.ts`: dos tests nuevos (T16).
- `package.json`: `@capacitor/browser: 8.0.5`.
- Mocks de `GET /public/auth-config` (`{ oidc: null }`) en `src/test/render-app.tsx` (calentamiento), `features/settings/settings-page.test.tsx` y `features/auth/login-page.test.tsx`, que es donde el spec los pide. **También** hacían falta en `features/mobile/{back-button-handler,server-screen,welcome}.test.tsx`, `features/settings/use-user-locale.test.tsx`, `features/notifications/local-reminders-refresh.test.tsx` y `features/vehicles/vehicle-save-errors.test.tsx`: esos tests acaban en `/login` o en `/settings`, que ahora piden auth-config, y fallaban por una «Unmocked request». En ellos solo se ha añadido esa ruta al `mockApi`.

### `apps/mobile`
- `package.json`: `@capacitor/browser: 8.0.5`. `pnpm --filter @ikrive/mobile exec cap update android` ha regenerado `android/capacitor.settings.gradle` y `android/app/capacitor.build.gradle`.
- `android/app/src/main/AndroidManifest.xml`: intent filter `VIEW` + `DEFAULT` + `BROWSABLE` con `@string/custom_url_scheme` y host `oidc` en `MainActivity` (D2).
- `test/config.test.mjs`: `@capacitor/browser` en la lista de plugins y el test `opens the app from com.ikrive.app://oidc links`.

### Docs y otros
- `docs/self-hosting.md`: sección «Inicio de sesión con OIDC (SSO)» tras «Variables de entorno». Incluye las variables, el `redirect_uri`, un ejemplo completo con Authentik (proveedor, aplicación y `.env`), las reglas de las cuentas y la vinculación, el aviso de emails reciclados, la app de Android y el aviso del log de accesos del proxy.
- `docs/mobile.md`: un párrafo en «Conectar con tu servidor» que enlaza a esa sección.
- `apps/api/test/config-docs.test.ts`: `documents the OIDC setup`.
- `pnpm-lock.yaml`: `@capacitor/browser` 8.0.5.

## Trazabilidad R → test

Rutas relativas a `apps/web/src/` salvo que se indique otra cosa.

| R | Test |
|---|---|
| R1 | `features/auth/login-page.test.tsx` › `shows the OIDC button with the provider name`; `features/oidc/queries.test.tsx` › `reads the auth config: a provider` |
| R2 | `features/auth/login-page.test.tsx` › `hides the OIDC button without OIDC: no OIDC / an older server (404) / a failing server (500)`; `features/oidc/queries.test.tsx` › `reads the auth config: …`, `fails to read the auth config when the server fails` |
| R3 | `features/auth/login-page.test.tsx` › `starts the web OIDC login` |
| R4 | `features/auth/login-page.test.tsx` › `starts the app OIDC login in the system browser`; `lib/native-browser.test.ts` › `opens the URL in the system browser` |
| R5 | `features/oidc/pkce.test.ts` › `derives the S256 challenge of RFC 7636`, `creates a 43-character base64url verifier`; `login-page.test.tsx` › `starts the app OIDC login in the system browser` |
| R6 | `features/auth/login-page.test.tsx` › `shows the message of an OIDC error: <cada código> / an unknown value`; `features/oidc/error-code.test.ts` › `keeps a known code and maps anything else to provider_error` |
| R7 | `i18n/locales.test.ts` › `defines a message for every OIDC error code` |
| R8 | `i18n/locales.test.ts` › `explains how to link from account_not_linked` |
| R9 | `features/oidc/app-login-page.test.tsx` › `asks for a tap before opening the app`; `features/oidc/app-link.test.ts` › `builds the app links`, `parses the app-login fragment` |
| R10 | `features/oidc/app-login-page.test.tsx` › `removes the fragment` (y la espera de `hash === ''` en `links back to the app with the error`) |
| R11 | `features/oidc/app-login-page.test.tsx` › `links back to the app with the error: account_not_linked / nope`; `app-link.test.ts` › `parses the app-login fragment` |
| R12 | `features/oidc/app-login-page.test.tsx` › `shows no app link without a valid fragment: no fragment / an empty code / another parameter` |
| R13 | `apps/mobile/test/config.test.mjs` › `opens the app from com.ikrive.app://oidc links` |
| R14 | `features/oidc/app-link.test.ts` › `rejects other links: …` (15 casos); `features/oidc/app-url-handler.test.tsx` › `ignores a malformed link: …` |
| R15 | `features/oidc/pending.test.ts` › `rejects an expired verifier`, `rejects a verifier of another server`; `app-url-handler.test.tsx` › `ignores a link without a pending verifier: absent / expired / of another server` |
| R16 | `features/oidc/pending.test.ts` › `takes the pending verifier once`, `deletes the verifier even when rejected`, `ignores a corrupt entry`; `app-url-handler.test.tsx` › `exchanges the code with the pending verifier`, `deletes the verifier when the exchange fails: …` |
| R17 | `features/oidc/app-url-handler.test.tsx` › `exchanges the code with the pending verifier` |
| R18 | `features/oidc/error-code.test.ts` › `maps exchange failures`; `app-url-handler.test.tsx` › `deletes the verifier when the exchange fails: 400 INVALID_CODE / 403 without code / 429`, `reports an exchange that never reached the server` |
| R19 | `features/oidc/app-url-handler.test.tsx` › `opens the login with the error of the link` |
| R20 | `lib/native-app-url.test.ts` › `forwards app URLs and the launch URL`, `forwards nothing without a launch URL`; `app-url-handler.test.tsx` › `handles the launch URL once` |
| R21 | `features/oidc/account-link-section.test.tsx` › `shows the linked status: Vinculada / Sin vincular`; `queries.test.tsx` › `tells whether the account is linked: …` |
| R22 | `features/oidc/account-link-section.test.tsx` › `hides the section without OIDC`, `hides the section in the app` |
| R23 | `features/oidc/account-link-section.test.tsx` › `starts the link: not linked / already linked` |
| R24 | `features/oidc/account-link-section.test.tsx` › `shows why the link could not start: 503 / 500` |
| R25 | `features/oidc/account-link-section.test.tsx` › `confirms a linked account` |
| R26 | `features/oidc/account-link-section.test.tsx` › `shows the link error: email_mismatch / <b>nope</b> / provider_unavailable` (este último sin OIDC en auth-config) |
| R27 | `i18n/locales.test.ts` › `es and en define the same keys` |
| R28 | `apps/api/test/config-docs.test.ts` › `documents the OIDC setup` |
| R29 | `apps/api/test/config-docs.test.ts` › `documents the OIDC setup` (aviso de emails reciclados) |
| R30 | `apps/api/test/config-docs.test.ts` › `documents the OIDC setup` (log de accesos del proxy) |
| R31 | `pnpm harness --full` (abajo) |
| R32 | `features/auth/login-page.test.tsx` › `shows the message of an OIDC error: …`: la URL queda sin `oidc_error`, `router.history.length === 1` y el mensaje sigue en el `role="alert"` |

## Verificación

`pnpm harness --full` en una sola pasada, al final:

```
[OK]    108 features: 101 done, 6 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #92 oidc-login-web (in_progress)
[OK]    Rama actual: feat/oidc-login-web
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test
        apps/web       129 files, 975 tests passed
        apps/api        56 files, 853 tests passed
        packages/shared 43 files, 328 tests passed
        packages/db      1 file,    3 tests passed
        apps/mobile     32 tests passed
        e2e              6 tests passed
[OK]    Arnés en verde.
```

Mientras trabajaba solo ejecuté ficheros de test sueltos de lo que estaba tocando: no lancé ninguna pasada completa aparte de esta.

### Revisión visual (T18)

No se ha usado `pnpm dev` con la API. Sin un IdP real, `auth-config` devuelve `oidc: null` y el botón no se pintaría. En su lugar:
- Arranqué solo Vite (`npx vite --port 5199 --strictPort` en `apps/web`).
- Un script de `playwright-core` con `/usr/bin/google-chrome` simuló la API con `page.route` (`/me`, `/public/auth-config` → `{ oidc: { name: 'Authentik' } }`, `/auth/list-accounts` con una cuenta `oidc`, `/settings`, etc.).
- Hice las capturas en claro (1280×900), oscuro (`colorScheme: 'dark'`) y móvil (390×844).
- Al terminar paré Vite por PID: mis procesos 480061, 480077 y 480078, tras comprobar su línea de órdenes y su directorio.

Lo que comprobé en las capturas:
- `/login`: el separador «o» y el botón «Entrar con Authentik» van bajo «Iniciar sesión».
- `/login?oidc_error=account_not_linked`: el mensaje aparece en rojo sobre el botón. La URL final era `/login`, así que el parámetro se quitó también en un Chrome real.
- `/app-login#code=…`: se ven el aviso (`Warning`) y el botón «Abrir la app». Con `#error=…` aparecen el mensaje y el botón «Volver a la app», sin el aviso. En los dos casos la URL final era `/app-login`, sin fragmento.
- Ajustes: la tarjeta «Inicio de sesión con Authentik» sale tras «Preferencias», con el badge «Vinculada» y «Volver a vincular». En escritorio la captura de Ajustes es del viewport: la tarjeta se ve, pero su botón queda en el borde inferior. En la captura móvil se ve entera.
- En oscuro, los tokens existentes se leen bien: no hay colores nuevos.

Capturas, fuera del repo, todas en `/tmp/claude-1000/-home-alvaro-dev-personal-ikrive/2f0f5098-a3d3-4a27-b27e-01140a64b970/scratchpad/oidc-login-web-CG00V8/shots/`. Cada vista tiene tres variantes con sufijo `-light`, `-dark` y `-mobile`:
- `login-{light,dark,mobile}.png`
- `login-error-{light,dark,mobile}.png`
- `app-login-code-{light,dark,mobile}.png`
- `app-login-error-{light,dark,mobile}.png`
- `settings-{light,dark,mobile}.png`

En la misma carpeta están el script (`capture.mjs`), el log de Vite y la salida completa del arnés (`harness.log`).

No se ha probado en un dispositivo Android ni con un IdP real. El spec lo deja para #93.

## Desviaciones del spec

1. **`startLink` y `linked` no usan `api.post`/`api.get` (D10).** Los endpoints de Better Auth responden a los errores con `{ code?, message }`, no con problem+json. `toApiError` (`lib/api-client.ts`) toma ese cuerpo como el `Problem` y se pierde `status`, así que un 503 no se podría distinguir (R24). En `http.ts` hay un helper `authRequest()` que usa `apiFetch` (sin cuerpo ni `content-type`) y construye el `ApiError` con el status de la respuesta. Así no hace falta tocar `api-client.ts`, que queda fuera del design. `config()` sí usa `api.get`, porque `/public/auth-config` es de Fastify.
2. **La tarjeta de Ajustes usa `useQuery` y no `useSuspenseQuery` + `<Suspense fallback={null}>` (design › UI).** Con suspense, un auth-config o un `list-accounts` que fallara llegaría al `errorComponent` de la ruta y rompería Ajustes entero. Con `useQuery`, la tarjeta no se pinta mientras carga o si falla, y el resto de Ajustes no espera: es la intención de «sin bloquear el resto». Si `list-accounts` falla, la tarjeta sale sin badge y con el botón.
3. **`/login` también reacciona a un `oidc_error` que llega con la página ya montada (D8).** El mensaje inicializa el estado, como dice D8, y además el efecto lo vuelve a poner cuando cambia `oidc_error`. Sin eso, el `AppUrlHandler`, que navega a `/login?oidc_error=` normalmente con el login ya abierto, no mostraría el error, porque el inicializador de `useState` no se vuelve a ejecutar. Afecta a R18 y R19.
4. **Toasts de Ajustes con `id: 'oidc-link'`.** Así StrictMode (en desarrollo) no los duplica.
5. **En la guía, sobre la caducidad en la app** pone «unos minutos», no «10 minutos». La cookie `state` dura 5 min y `oidc_flow` 10, así que el límite real depende del tramo del flujo.

No hay requisitos nuevos ni cambios en la API.

## Cambios tras Gate 2

El humano pidió aplicar los avisos 1 y 2 de `progress/review_oidc-login-web.md`. No hay más cambios.

1. **`apps/web/src/features/oidc/app-link.ts` › `parseAppLink` (aviso 2, R14).** Ya no usa `new URL()`. Compara como texto el prefijo exacto `com.ikrive.app://oidc` (`APP_LINK_BASE`), que debe ir seguido de `?` o `/?`, y rechaza cualquier `#`. La query se parsea con `URLSearchParams` y pasa por el mismo `parseParams` de antes: exactamente un parámetro, `code` con `^[A-Za-z0-9_-]{1,256}$` o `error` normalizado con `toOidcErrorCode`. Así un WebView anterior a Chromium ~130, que deja `host` vacío en esquemas no especiales, acepta el enlace igual. Puerto (`oidc:80`), credenciales (`user@oidc`) y otro host (`oidcx`, `oidc.evil.com`) no casan con el prefijo. Decisión: el esquema y el host se comparan tal cual, en minúsculas, como en el intent filter del APK. Antes `COM.IKRIVE.APP://oidc` se aceptaba porque `URL` pasa el esquema a minúsculas; ahora se rechaza.
   - `app-link.test.ts` › `rejects other links`: siguen los 15 casos y hay 10 nuevos: `oidcx`, `oidc.evil.com`, esquema en mayúsculas, host en mayúsculas, `:/oidc`, `oidc:80/?`, `oidc//?`, espacio inicial, `oidc/` sin parámetros y `oidc?` vacío.
   - `app-link.test.ts` › `does not rely on the URL parser of the WebView`: con `vi.stubGlobal('URL', …)`, un `URL` que lanza al construirse, sigue aceptando `?code=` y `/?error=` y sigue rechazando `oidcx`, `oidc:80` y `user@oidc`.
2. **`apps/web/src/features/oidc/app-url-handler.test.tsx` (aviso 1, R16).** El handler mockeado de `POST /auth/oidc/exchange` guarda en `pendingAtExchange` el valor de `localStorage.getItem(PENDING_KEY)` en el momento de la petición. `exchanges the code with the pending verifier` y los tres casos de `deletes the verifier when the exchange fails` comprueban `pendingAtExchange` `=== [null]`.

Trazabilidad añadida: R14 → `app-link.test.ts` › `rejects other links` (25 casos) y `does not rely on the URL parser of the WebView`. R16 → `app-url-handler.test.tsx` › `exchanges the code with the pending verifier` y `deletes the verifier when the exchange fails` (verifier ya borrado al salir la petición).

Verificación: una sola pasada de `pnpm harness --full`, en verde (exit 0). Lint, typecheck y tests: web 986 (antes 975, con 11 nuevos), api 853, shared 328, db 3, mobile 32, e2e 6. Log completo: `/tmp/claude-1000/-home-alvaro-dev-personal-ikrive/2f0f5098-a3d3-4a27-b27e-01140a64b970/scratchpad/harness-gate2.log`.
