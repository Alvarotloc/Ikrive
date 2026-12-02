# Tasks — oidc-login-web

Sin cambios en la API. Rutas relativas a `apps/web/src/` salvo que se indique otra cosa. Los tests de componente usan `renderApp`/`renderWithProviders` y `mockApi`; la plataforma nativa, `vi.stubEnv('MODE', 'native')` + `setServerMode`; los módulos `lib/native-*`, `vi.mock`.

## Lógica pura

- [ ] T1 — `features/oidc/pkce.ts` y su test `features/oidc/pkce.test.ts`: `derives the S256 challenge of RFC 7636` (vector del apéndice B) y `creates a 43-character base64url verifier` (dos llamadas distintas). Cubre: R5.
- [ ] T2 — `features/oidc/pending.ts` y `features/oidc/pending.test.ts` (`localStorage` en memoria como `lib/app-mode.test.ts`): `takes the pending verifier once`, `rejects an expired verifier` (10 min + 1 ms), `rejects a verifier of another server`, `deletes the verifier even when rejected` y `ignores a corrupt entry`. Cubre: R15, R16.
- [ ] T3 — `features/oidc/error-code.ts` y `features/oidc/error-code.test.ts`: `keeps a known code and maps anything else to provider_error` y `maps exchange failures` (403 sin `code`, 400 `INVALID_CODE`, 429, 403 `INVALID_ORIGIN`, red). Cubre: R6, R18.
- [ ] T4 — `features/oidc/app-link.ts` y `features/oidc/app-link.test.ts`: `builds the app links`, `parses a code or an error link` y `rejects other links` (`it.each`: otro esquema, otro host, ruta, fragmento, `code` y `error` juntos, dos `code`, `code` vacío o con caracteres fuera de base64url, URL no válida); `parses the app-login fragment` (`#code=`, `#error=` desconocido → `provider_error`, vacío, basura). Cubre: R9, R11, R12, R14.

## Datos

- [ ] T5 — `oidc` en `lib/data-source/types.ts`, `http.ts` y `local/index.ts`; `authConfig` y `oidcLinked` en `lib/query-keys.ts`; `features/oidc/queries.ts`. Tests en `features/oidc/queries.test.tsx`: `reads the auth config` (`{ oidc: { name } }`, `null`, 404 → `null`) y `tells whether the account is linked` (`credential` solo → `false`, con `oidc` → `true`). Cubre: R1, R2, R21.

## Login

- [ ] T6 — `lib/external-navigation.ts` (`goTo`), `features/oidc/start-login.ts` y `features/oidc/oidc-login-button.tsx`; `routes/login.tsx` con `validateSearch` (`oidc_error`) y el botón; al montar con `oidc_error`, `navigate({ search: {}, replace: true })` (D8). Añadir `GET /public/auth-config` a los mocks de `features/auth/login-page.test.tsx`. Cubre: R1, R2, R3, R4, R6, R32.
- [ ] T7 — Tests en `features/auth/login-page.test.tsx`: `shows the OIDC button with the provider name`, `hides the OIDC button without OIDC` (`it.each`: `null`, 404, 500; el formulario de contraseña sigue), `starts the web OIDC login` (`goTo('/api/auth/oidc/login')`, ninguna petición `fetch` nueva) y `shows the message of an OIDC error` (`it.each` sobre `OIDC_ERROR_CODES` y un valor desconocido → texto de `provider_error`, sin el valor; después la URL queda sin `oidc_error` y el mensaje sigue visible en el `role="alert"`). Cubre: R1, R2, R3, R6, R32.
- [ ] T8 — `lib/native-browser.ts` y `lib/native-browser.test.ts` (`opens the URL in the system browser`, `vi.mock('@capacitor/browser')`). Test en `features/auth/login-page.test.tsx`: `starts the app OIDC login in the system browser` (nativo + servidor; `openInBrowser` con `client=app` y el challenge del verifier guardado en `ikrive.oidcPending` con ese servidor). Cubre: R4, R5.

## `/app-login`

- [ ] T9 — `routes/app-login.tsx` (D9) y `features/oidc/app-login-page.test.tsx`: `asks for a tap before opening the app` (aviso visible, enlace con `href` `com.ikrive.app://oidc?code=…`, ninguna navegación ni `goTo`), `removes the fragment` (`router.state.location.hash` vacío y el enlace sigue), `links back to the app with the error` (mensaje y `?error=`; valor desconocido → `provider_error`; sin el aviso) y `shows no app link without a valid fragment` (`it.each`: sin fragmento, `#code=` vacío, `#foo=1`). Cubre: R9, R10, R11, R12.

## Vuelta a la app

- [ ] T10 — `lib/native-app-url.ts` y `lib/native-app-url.test.ts`: `forwards app URLs and the launch URL` (`vi.mock('@capacitor/app')`; `appUrlOpen` y `getLaunchUrl` llegan al listener; sin URL de lanzamiento, nada) y `removes the listener`. Cubre: R20.
- [ ] T11 — `features/oidc/app-url-handler.tsx` montado en `routes/__root.tsx` con `isNativeApp()`; `browser|app-url` en `NATIVE_ONLY_MODULES` de `features/pwa/config.ts` (`features/pwa/native-only.test.ts` en verde). Cubre: R14, R15, R16, R17, R18, R19, R20.
- [ ] T12 — Tests en `features/oidc/app-url-handler.test.tsx` (`renderApp('/login')` nativo con servidor, `vi.mock('@/lib/native-app-url')` capturando el listener): `exchanges the code with the pending verifier` (cuerpo `{ code, codeVerifier }`, token de `set-auth-token` guardado, pantalla `/`, sin `ikrive.oidcPending`), `deletes the verifier when the exchange fails` (`it.each` con 400 `INVALID_CODE`, 403 sin `code`, 429 → `/login?oidc_error=` con `flow_expired`, `account_disabled`, `provider_error`; sin `ikrive.oidcPending`), `ignores a link without a pending verifier` (ausente, caducado, de otro servidor: ninguna petición y misma ruta), `ignores a malformed link` (`ikrive.oidcPending` intacto), `opens the login with the error of the link` (`?error=account_not_linked` → su mensaje) y `handles the launch URL once` (la misma URL dos veces → un solo canje). Cubre: R14, R15, R16, R17, R18, R19, R20.
- [ ] T13 — `@capacitor/browser` 8.0.5 en `apps/web/package.json` y `apps/mobile/package.json` (`pnpm install`, `pnpm --filter @ikrive/mobile exec cap update android`); intent filter de D2 en `AndroidManifest.xml`; en `apps/mobile/test/config.test.mjs`, `@capacitor/browser` en la lista de plugins y el test `opens the app from com.ikrive.app://oidc links`. Cubre: R4, R13.

## Ajustes

- [ ] T14 — `features/oidc/account-link-section.tsx` y `routes/_app/settings.tsx` (sección tras «Preferencias», `validateSearch`, toasts y limpieza de D7). Añadir `GET /public/auth-config` (`{ oidc: null }`) al calentamiento de `test/render-app.tsx` y a `features/settings/settings-page.test.tsx`. Cubre: R21, R22, R23, R24, R25, R26.
- [ ] T15 — Tests en `features/oidc/account-link-section.test.tsx` (`renderApp('/settings')`): `shows the linked status` (`it.each`: «Vinculada» con una cuenta `oidc`, «Sin vincular» sin ella), `hides the section without OIDC or in the app` (sin OIDC; nativo con servidor: ni la sección ni `GET /auth/list-accounts`), `starts the link` (`POST /auth/oidc/link` sin cuerpo ni `content-type`, `goTo(url)`; también ya vinculada), `shows why the link could not start` (503 → mensaje de `provider_unavailable`, 500 → error genérico, sin `goTo`), `confirms a linked account` (`?oidc=linked` → toast y URL sin parámetros) y `shows the link error` (`?oidc_error=email_mismatch` y un valor desconocido → toast con su mensaje y URL sin parámetros, también sin OIDC en auth-config). Cubre: R21, R22, R23, R24, R25, R26.

## Textos y docs

- [ ] T16 — Textos en `i18n/locales/es.json` y `en.json`. En `i18n/locales.test.ts`: `defines a message for every OIDC error code` (bucle sobre `OIDC_ERROR_CODES`) y `explains how to link from account_not_linked` (es: «contraseña» y «Ajustes»; en: «password» y «Settings»); el test de paridad de claves sigue en verde. Cubre: R7, R8, R27.
- [ ] T17 — Sección «Inicio de sesión con OIDC (SSO)» en `docs/self-hosting.md` (contenido de design › Docs) y enlace en `docs/mobile.md`. Test `documents the OIDC setup` en `apps/api/test/config-docs.test.ts`: encabezado, `/api/auth/callback/oidc`, las cuatro `OIDC_` en un bloque de ejemplo, el nombre del proveedor del ejemplo, el aviso de reciclado de emails y el del log de accesos del proxy. Cubre: R28, R29, R30.

## Cierre

- [ ] T18 — Revisión visual (`/login` con OIDC y error, `/app-login`, Ajustes) en claro, oscuro y móvil; capturas en `progress/impl_oidc-login-web.md`. Cubre: R1, R9, R21.
- [ ] T19 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_oidc-login-web.md`. Cubre: R31.
