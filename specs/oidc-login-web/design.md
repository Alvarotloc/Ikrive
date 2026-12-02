# Design — oidc-login-web

Solo cliente y documentación: la API no cambia, ni la BD ni las migraciones. El contrato que se consume es el de `specs/oidc-link-app-api/design.md` («Contrato HTTP completo para #92»).

## Flujos

```
Web:  /login ─botón─▶ location.assign(/api/auth/oidc/login) ─▶ IdP ─▶ … ─▶ /           (o /login?oidc_error=)
Link: /settings ─Vincular─▶ POST /api/auth/oidc/link → {url} ─▶ location.assign(url) ─▶ IdP ─▶ /settings?oidc=linked (o ?oidc_error=)
App:  /login (WebView) ─botón─▶ guarda verifier ─▶ Custom Tab: <servidor>/api/auth/oidc/login?client=app&code_challenge=…
      ─▶ IdP ─▶ <servidor>/app-login#code=… (Custom Tab) ─toque─▶ com.ikrive.app://oidc?code=…
      ─▶ MainActivity (singleTask, cierra la Custom Tab) ─▶ appUrlOpen ─▶ toma el verifier ─▶ POST exchange ─▶ /
```

## Decisiones

**D1 — Navegador del sistema desde la APK: `@capacitor/browser` 8.0.5** (Custom Tabs en Android; la última 8.x, `peer @capacitor/core >=8`). `Browser.open({ url })`. La Custom Tab comparte las cookies de Chrome (la cookie `state` y `oidc_flow` del servidor viven ahí) y se abre en la tarea de la app: cuando el enlace `com.ikrive.app://` vuelve a `MainActivity` (`singleTask`), Android cierra lo que hay encima y el usuario vuelve directamente a la app.
*Descartada:* navegar fuera del WebView (`location.assign` o `window.open` a una URL del servidor) y dejar que el bridge de Capacitor la mande a Chrome con `ACTION_VIEW`. No añade dependencia, pero depende de un comportamiento implícito (cambia con `server.allowNavigation`), abre Chrome como otra tarea, deja la pestaña abierta tras volver y no se puede probar con un mock del plugin. *Descartada también:* iniciar en el WebView (ya descartado en #100: pierde la cookie `state` y muchos IdP lo bloquean).

**D2 — Esquema propio `com.ikrive.app`, host `oidc`.** Es el `appId` en orden DNS inverso (RFC 8252 §7.1) y ya está en `res/values/strings.xml` como `custom_url_scheme`. Intent filter en `MainActivity`:

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="@string/custom_url_scheme" android:host="oidc" />
</intent-filter>
```

El enlace lleva el código en la query (`com.ikrive.app://oidc?code=…` o `?error=…`): no pasa por ningún servidor. Sin `autoVerify`.
*Descartadas:* App Links `https` verificados (necesitan `assetlinks.json` en cada servidor autoalojado; fuera de alcance en #100); URL `intent://…;package=com.ikrive.app;end` desde `/app-login` (fijaría el paquete y evitaría que otra app con el mismo esquema reciba el enlace, pero no la entienden todos los navegadores y, sin la app, manda a una ficha de Play Store que no existe). Una app maliciosa que reciba el código no puede canjearlo: le falta el verifier, que solo está en el almacenamiento de Ikrive (PKCE).

**D3 — Verifier pendiente en `localStorage`**, clave `ikrive.oidcPending`, valor JSON `{ verifier, serverUrl, createdAt }`, **10 minutos** de vida (lo que dura la cookie `oidc_flow`: después el servidor ya no completa ese flujo). Uno solo: un login nuevo sobrescribe el anterior. `takePendingLogin(serverUrl, now)` **lee y borra siempre** y devuelve el verifier solo si es vigente y de ese servidor; así se borra antes de la petición y no puede quedar tras un canje, falle o no (R16). Un JSON corrupto cuenta como ausente.
*Descartadas:* `sessionStorage` o memoria (Android puede matar el WebView mientras el usuario está en la Custom Tab, y se perdería); `@capacitor/preferences` (otro plugin, asíncrono y sin más protección: el token de sesión ya vive en el mismo `localStorage` del WebView).

**D4 — Validación del enlace entrante** (`parseAppLink(url)`, función pura): `new URL(url)`; protocolo `com.ikrive.app:`, host `oidc`, ruta vacía o `/`, sin fragmento; exactamente un parámetro, `code` con `^[A-Za-z0-9_-]{1,256}$` (el rango que acepta el servidor) o `error` (normalizado con `toOidcErrorCode`: lo desconocido pasa a `provider_error`). Cualquier otra cosa → `null` y se ignora sin tocar el verifier (R14). Con un enlace válido, `takePendingLogin(getServerUrl())`: sin verifier vigente, nada (R15). Así, una URL lanzada dos veces (`getLaunchUrl` tras recargar el WebView, o `appUrlOpen` y `getLaunchUrl` juntos) solo actúa la primera.

**D5 — Errores del canje** (R18): 403 sin `code` → `account_disabled` (hook de desactivados); 400 `INVALID_CODE` → `flow_expired` (caducado, usado u otro verifier: repetir); cualquier otro (`INVALID_ORIGIN`, 429, 400 de validación, red) → `provider_error`. Se navega a `/login?oidc_error=<código>`, la misma pantalla que la web.

**D6 — Vinculación en Ajustes: solo web, justo después de «Preferencias»**, tarjeta «Inicio de sesión con <name>» con `Badge` de estado («Vinculada» / «Sin vincular»), una descripción (el email del proveedor tiene que ser el de la cuenta y verificado; la contraseña se conserva) y el botón «Vincular con <name>» (o «Volver a vincular», siempre activo: volver a vincular es válido). Condición: `!isNativeApp()` y `oidc` no nulo.
*La app no muestra el estado vinculado* (ni la sección): no puede vincular (`POST link` exige cookie) y un estado sin acción no ayuda; `account_not_linked` ya manda a la web. *Descartada:* mostrarlo en la app en solo lectura con `list-accounts` por Bearer (otra petición y otra rama de UI sin acción posible).

**D7 — Vuelta a Ajustes:** `validateSearch` con `oidc` (`'linked'`) y `oidc_error` (texto), ambos con `.catch(undefined)`. Al montar, un `toast.success` o `toast.error` con el mensaje y `navigate({ search: {}, replace: true })` para quitar los parámetros (no se repite al recargar). Se hace en la página, no en la sección: un `provider_unavailable` puede llegar con auth-config ya en `null` y la sección oculta. `list-accounts` se invalida con `?oidc=linked`.

**D8 — Errores en `/login`** (R6, R32): `validateSearch` con `oidc_error` (texto, `.catch(undefined)`); el mensaje inicializa el estado `error` que ya pinta el `role="alert"`, y un envío del formulario lo sustituye. Al montar, tras leerlo, `navigate({ search: {}, replace: true })` quita el parámetro como en D7; el mensaje sigue en el estado local, así que no desaparece al limpiar la URL y no reaparece al recargar.

**D9 — `/app-login`:** ruta pública (sin `beforeLoad`), con `AuthLayout`. Lee `useLocation().hash` una vez (estado inicial), lo interpreta con `parseAppLoginFragment` y hace `navigate({ to: '/app-login', hash: '', replace: true })`. El enlace es un `<a href>` real (`Button asChild`): el toque es el gesto que Chrome exige para abrir un esquema propio. Sin fragmento válido: «Puedes cerrar esta página» y ningún enlace. Con `#error`, el aviso de «si no has iniciado tú…» no se muestra.

**D10 — auth-config, estado y vinculación en `DataSource`** (`oidc` en `types.ts`), por la regla de `queries.ts`: en HTTP, `config()` = `api.get('/public/auth-config')` validado con `authConfigSchema`, y un 404 o un cuerpo inválido → `{ oidc: null }`; `linked()` = `api.get('/auth/list-accounts')` → `some(providerId === 'oidc')`; `startLink()` = `api.post('/auth/oidc/link')` (sin cuerpo ni `content-type`). En local: `config` → `{ oidc: null }`, los otros dos `unsupported()`. El canje no va en `DataSource`: es parte del inicio de sesión, como `signIn.email`, y usa `authClient.$fetch('/oidc/exchange', …)`, cuyo `onSuccess` ya guarda `set-auth-token`.

## Archivos

**`apps/web`**
- `src/features/oidc/pkce.ts` — `createVerifier(): string`, `challengeOf(verifier): Promise<string>` (`crypto.getRandomValues`, `crypto.subtle.digest`; `https://localhost` es contexto seguro).
- `src/features/oidc/pending.ts` — `PENDING_KEY`, `PENDING_TTL_MS = 600_000`, `savePendingLogin(verifier, serverUrl, now = Date.now())`, `takePendingLogin(serverUrl, now = Date.now()): string | null`.
- `src/features/oidc/error-code.ts` — `toOidcErrorCode(value: unknown): OidcErrorCode`, `exchangeErrorCode(error: { status: number; code?: string }): OidcErrorCode`.
- `src/features/oidc/app-link.ts` — `APP_LINK_BASE = 'com.ikrive.app://oidc'`, `type AppLinkResult = { code: string } | { error: OidcErrorCode }`, `appLinkUrl(result): string`, `parseAppLink(url: string): AppLinkResult | null`, `parseAppLoginFragment(hash: string): AppLinkResult | null`.
- `src/features/oidc/queries.ts` — `authConfigQuery` (`staleTime: 0`: el servidor puede activar OIDC sin reiniciar la app), `oidcLinkedQuery`, `useStartOidcLink()`.
- `src/features/oidc/start-login.ts` — `startOidcLogin()`: web → `goTo('/api/auth/oidc/login')`; app → verifier, `savePendingLogin`, `import('@/lib/native-browser')` y `openInBrowser(url)`.
- `src/features/oidc/oidc-login-button.tsx` — separador «o» y botón `variant="outline"`; `useQuery(authConfigQuery)` (no suspense: el login no espera).
- `src/features/oidc/app-url-handler.tsx` — `AppUrlHandler`, como `NotificationTapHandler` (flag `active`, `stop` al desmontar, errores tragados). Con un resultado: `takePendingLogin`, canje o navegación al login.
- `src/features/oidc/account-link-section.tsx` — D6.
- `src/lib/native-browser.ts` — `openInBrowser(url)` → `Browser.open({ url })`.
- `src/lib/native-app-url.ts` — `onAppUrl(listener)`: `App.addListener('appUrlOpen')` y después `App.getLaunchUrl()` una vez; devuelve la función que quita el listener.
- `src/lib/external-navigation.ts` — `goTo(url)` = `location.assign(url)` (jsdom no deja espiar `location.assign`: los tests hacen `vi.mock` de este módulo).
- `src/lib/data-source/{types,http}.ts`, `local/index.ts` — D10. `src/lib/query-keys.ts` — `authConfig`, `oidcLinked`.
- `src/routes/login.tsx` — D8 y `<OidcLoginButton />`. `src/routes/app-login.tsx` — D9. `src/routes/_app/settings.tsx` — D7 y la sección. `src/routes/__root.tsx` — `{isNativeApp() && <AppUrlHandler />}`.
- `src/features/pwa/config.ts` — `browser|app-url` en `NATIVE_ONLY_MODULES`.
- `package.json` — `@capacitor/browser: 8.0.5`.
- `src/i18n/locales/{es,en}.json` — `auth.oidc.{signIn,or}`, `auth.oidcErrors.<código>` (11), `appLogin.*`, `settings.oidc.*`.
- Tests de apoyo: `GET /public/auth-config` en el calentamiento de `src/test/render-app.tsx`, en `settings-page.test.tsx` y en `login-page.test.tsx`.

**`apps/mobile`**
- `package.json` — `@capacitor/browser: 8.0.5`; `pnpm --filter @ikrive/mobile exec cap update android` regenera `capacitor.settings.gradle` y `app/capacitor.build.gradle` (versionados).
- `android/app/src/main/AndroidManifest.xml` — D2.
- `test/config.test.mjs` — el intent filter y `@capacitor/browser` en la lista de plugins con la misma versión.

**Docs**
- `docs/self-hosting.md` — sección nueva «Inicio de sesión con OIDC (SSO)», tras «Variables de entorno»: qué hace cada variable; `redirect_uri` `BASE_URL/api/auth/callback/oidc`; ejemplo con **Authentik** (proveedor OAuth2/OpenID, cliente confidencial, scopes `openid profile email`, `OIDC_ISSUER_URL=https://auth.example.com/application/o/ikrive/` con la barra final del `issuer`); cuentas (primer login crea cuenta salvo `DISABLE_SIGNUP`; un usuario con contraseña recibe `account_not_linked` y vincula en Ajustes desde la web); la app (`TRUSTED_ORIGINS` con `https://localhost`, navegador del sistema, toque en «Abrir la app», cierra la sesión web de ese navegador); avisos de R29 y R30.
- `apps/api/test/config-docs.test.ts` — test de la sección.
- `docs/mobile.md` — una línea en «Conectar con tu servidor» que enlaza a la sección.

## Contrato HTTP

Sin cambios en la API. Lo que pide el cliente: `GET /api/public/auth-config`, `GET /api/auth/oidc/login` (navegación), `POST /api/auth/oidc/link`, `POST /api/auth/oidc/exchange`, `GET /api/auth/list-accounts`. Respuestas y errores, en el contrato de #100.

## Tipos

```ts
// lib/data-source/types.ts
oidc: {
  config(): Promise<AuthConfig>;          // nunca rechaza por un 404
  linked(): Promise<boolean>;
  startLink(): Promise<{ url: string }>;
};
```

## UI

- Login: separador con «o» (no hay componente: dos `<span className="h-px flex-1 bg-border">` alrededor del texto) y `Button variant="outline" className="w-full"` con icono `KeyRound` de `lucide-react`. Mientras carga auth-config no se pinta nada (sin salto de diseño relevante: va al final del formulario, antes de «¿No tienes cuenta?»).
- `/app-login`: `AuthLayout`, `Warning` con el aviso, botón `accent` «Abrir la app»; con error, `role="alert"` y botón `outline` «Volver a la app».
- Ajustes: `Card` como `CalendarFeedSection`; la sección espera a auth-config sin bloquear el resto (`<Suspense>` propio, `fallback={null}`).
- Claro, oscuro y móvil con los tokens existentes; capturas en la revisión visual.

## Decisiones a validar (Gate 1)

1. D5: el mapeo de los fallos del canje (`INVALID_CODE` → `flow_expired`, 403 → `account_disabled`, resto → `provider_error`).
2. D2: esquema `com.ikrive.app://oidc` frente a `intent://` con paquete fijado.
3. D6: la app no muestra el estado vinculado.
4. D7/D8: en Ajustes el resultado de volver se muestra como toast; en `/login`, en un `role="alert"`. En ambos se quitan los parámetros con `replace`.
5. Ejemplo de la guía con Authentik (la prueba real de #93 puede usar otro IdP).
6. Sin E2E: `e2e/server.mjs` no tiene IdP falso y el flujo de la app necesita un dispositivo; lo cubren los tests de componente y la prueba manual de #93. No hay nada de CPU intensiva.

## Riesgos

- Si `appUrlOpen` y `getLaunchUrl` entregan la misma URL, el segundo no encuentra verifier (D4) y no hace nada.
- Con varios toques en el botón de la app, el verifier del primer login se sobrescribe: si ese flujo termina, su canje falla con `flow_expired`.
- Si la cookie `oidc_flow` se pierde, el servidor manda a `/login?oidc_error=flow_expired` **en la Custom Tab**, no a `/app-login`: el usuario ve el mensaje allí y vuelve a la app a mano. Es del servidor (#100); se documenta.
- El flujo de la app cierra la sesión web que hubiera en Chrome (#100, `complete`); va en la guía.
- Alguien que vea un `code_challenge` puede completar su propio login y pasarle el código a la app: lo limitan el toque, el aviso y que el verifier caduca y se borra al usarse.

## Fuera de alcance

Desvincular, vincular desde la app, logout en el IdP, App Links, varios proveedores, iOS (no hay app nativa), cambios en la API, la prueba manual con un IdP real (release-v0-4-0, #93).
