# Review — #92 oidc-login-web

**Veredicto:** APPROVED

Revisado sobre `feat/oidc-login-web`: `git diff main...HEAD` (solo el spec y `feature_list.json`), `git diff` y los ficheros sin trackear. Todo leído entero. Rutas relativas a `apps/web/src/` salvo que se indique otra cosa.

## Trazabilidad requirements ↔ tests
- R1: [x] `features/auth/login-page.test.tsx` › `shows the OIDC button with the provider name` (botón «Entrar con Authentik» y el de contraseña); `features/oidc/queries.test.tsx` › `reads the auth config: a provider`
- R2: [x] `login-page.test.tsx` › `hides the OIDC button without OIDC: no OIDC / 404 / 500` (espera a que se pida auth-config, sin botón y el login con contraseña sigue respondiendo); `queries.test.tsx` (404 y cuerpo inválido → `{ oidc: null }`, 500 rechaza)
- R3: [x] `login-page.test.tsx` › `starts the web OIDC login` (`goTo('/api/auth/oidc/login')` una vez, ningún `fetch` nuevo, sin verifier)
- R4: [x] `login-page.test.tsx` › `starts the app OIDC login in the system browser` (`openInBrowser` con `<servidor>/api/auth/oidc/login?client=app&code_challenge=<challengeOf(verifier guardado)>`, `serverUrl` guardado); `lib/native-browser.test.ts` (`Browser.open({ url })`)
- R5: [x] `features/oidc/pkce.test.ts` (vector del apéndice B de RFC 7636; 43 caracteres base64url y dos verifiers distintos)
- R6: [x] `login-page.test.tsx` › `shows the message of an OIDC error` (`it.each` sobre los 11 códigos y `<b>ataque</b>` → `provider_error`; el `role="alert"` no contiene el valor recibido); `features/oidc/error-code.test.ts`
- R7: [x] `i18n/locales.test.ts` › `defines a message for every OIDC error code` (es y en, cadena no vacía)
- R8: [x] `i18n/locales.test.ts` › `explains how to link from account_not_linked` (contraseña/Ajustes/web; password/Settings/web)
- R9: [x] `features/oidc/app-login-page.test.tsx` › `asks for a tap before opening the app` (aviso, `href` exacto, sin `goTo` ni peticiones); `app-link.test.ts`
- R10: [x] `app-login-page.test.tsx` › `removes the fragment` (`hash === ''`, `history.length === 1`, el enlace sigue)
- R11: [x] `app-login-page.test.tsx` › `links back to the app with the error` (mensaje, valor desconocido → `?error=provider_error`, sin aviso ni «Abrir la app», el alert no refleja el valor)
- R12: [x] `app-login-page.test.tsx` › `shows no app link without a valid fragment` (sin fragmento, `#code=`, `#foo=1`: ningún enlace)
- R13: [x] `apps/mobile/test/config.test.mjs` › `opens the app from com.ikrive.app://oidc links` (VIEW + DEFAULT + BROWSABLE, `@string/custom_url_scheme` = `com.ikrive.app`, host `oidc`, en `.MainActivity` `singleTask`, sin `autoVerify`)
- R14: [x] `app-link.test.ts` › `rejects other links` (15 casos); `app-url-handler.test.tsx` › `ignores a malformed link` (ninguna petición, misma ruta y `ikrive.oidcPending` intacto byte a byte)
- R15: [x] `app-url-handler.test.tsx` › `ignores a link without a pending verifier: absent / expired / of another server` (con `code` y con `error`: ninguna petición, `/login`, `history.length === 1`, sin alert); `pending.test.ts`
- R16: [x] `pending.test.ts` (`takePendingLogin` borra siempre, también al rechazar o con JSON corrupto) + `app-url-handler.test.tsx` › `exchanges the code…` y `deletes the verifier when the exchange fails` (sin `ikrive.oidcPending` tras canje correcto y fallido). Ver aviso 1.
- R17: [x] `app-url-handler.test.tsx` › `exchanges the code with the pending verifier` (cuerpo `{ code, codeVerifier }`, token `signed-token` guardado, pantalla «Hola, Ana» en `/`)
- R18: [x] `app-url-handler.test.tsx` › `deletes the verifier when the exchange fails` (400 `INVALID_CODE` → flow_expired, 403 sin code → account_disabled, 429 → provider_error, con su mensaje y la URL limpia) y `reports an exchange that never reached the server`; `error-code.test.ts` › `maps exchange failures`
- R19: [x] `app-url-handler.test.tsx` › `opens the login with the error of the link` (mensaje de `account_not_linked`, ningún canje, verifier borrado)
- R20: [x] `lib/native-app-url.test.ts` (`appUrlOpen` y `getLaunchUrl` llegan al mismo listener; sin URL de lanzamiento, nada); `app-url-handler.test.tsx` › `handles the launch URL once`
- R21: [x] `features/oidc/account-link-section.test.tsx` › `shows the linked status` («Vinculada» / «Sin vincular» según `providerId`); `queries.test.tsx` › `tells whether the account is linked`
- R22: [x] `account-link-section.test.tsx` › `hides the section without OIDC`, `hides the section in the app` (sin sección y 0 peticiones a `list-accounts`)
- R23: [x] `account-link-section.test.tsx` › `starts the link: not linked / already linked` (POST, `body` undefined, sin `content-type`, `goTo(url)`)
- R24: [x] `account-link-section.test.tsx` › `shows why the link could not start: 503 / 500` (mensaje de `provider_unavailable` / «Algo ha ido mal», sin `goTo`)
- R25: [x] `account-link-section.test.tsx` › `confirms a linked account` (toast, `search` vacío, `history.length === 1`)
- R26: [x] `account-link-section.test.tsx` › `shows the link error` (`email_mismatch`, `<b>nope</b>` → provider_error sin reflejarlo, `provider_unavailable` con auth-config sin OIDC; URL limpia)
- R27: [x] `i18n/locales.test.ts` › paridad de claves es/en (existente, en verde con las claves nuevas)
- R28: [x] `apps/api/test/config-docs.test.ts` › `documents the OIDC setup` (encabezado, `/api/auth/callback/oidc`, las cuatro `OIDC_` con valor en un bloque `dotenv`, Authentik)
- R29: [x] mismo test (aviso de emails reciclados y «herede esa dirección podría vincularse»)
- R30: [x] mismo test («log de accesos de un proxy inverso»)
- R31: [x] `pnpm harness --full` en verde (ver Checkpoints C6)
- R32: [x] `login-page.test.tsx` › `shows the message of an OIDC error` (`search` vacío, `history.length === 1` y el mensaje sigue en el alert)

## Tasks
- T1..T19: [x] (T18: capturas referenciadas en `progress/impl_oidc-login-web.md`; abiertas `login-error-mobile.png` y `app-login-code-dark.png`, correctas)

## Checkpoints
- C1: [x] `pnpm harness` OK; una sola feature activa (#92 `in_progress`); rama `feat/oidc-login-web`.
- C2: [x] requirements/design/tasks presentes; EARS con un `DEBE` por R y tabla que cubre los 11 acceptance; tasks todas `[x]`; cada R con test abierto y leído.
- C3: [x] El diff solo toca lo listado en design › Archivos. Fuera de esa lista: mocks de `GET /public/auth-config` en seis tests más (`mobile/*`, `use-user-locale`, `local-reminders-refresh`, `vehicle-save-errors`), necesarios porque esas pantallas ahora piden auth-config; justificado en el informe. `apps/api/src`, `packages/` y `docker/` sin cambios (solo `apps/api/test/config-docs.test.ts`, previsto en T17).
- C4: [x] API sin cambios (N/A). Web: dominio en `features/oidc/`, datos por `DataSource` + `queryOptions` (`queries.ts` no importa `api-client`), textos en es y en, `Badge`, `Card`, `Warning` y `AuthLayout` reutilizados. Sin lógica de dominio nueva para `packages/shared` (se reutilizan `OIDC_ERROR_CODES` y `authConfigSchema`).
- C5: [x] Sin `any` ni `@ts-ignore` nuevos (el `as any` de `routeTree.gen.ts` es generado); sin fechas ni km; sin `console.log`, código comentado ni TODOs; no hay subidas de ficheros.
- C6: [x] `harness.log` del implementer: lint, typecheck y test en verde (web 975, api 853, shared 328, db 3, mobile 32, e2e 6), lanzado a las 13:48:36, después de la última modificación de código (13:46:54); solo `tasks.md` cambió después. No lo he repetido por indicación del leader. Tests con resultados concretos; no tocan BD (cliente). Capturas claro/oscuro/móvil referenciadas.
- C7: [x] `progress/impl_oidc-login-web.md` con archivos, mapa R→test, verificación y desviaciones; `progress/current.md` describe la sesión; `docs/PLAN.md` no cambia (la fase OIDC sigue abierta hasta #93).

## Seguridad del flujo de la app (comprobado)
- **Verifier solo vigente y del servidor actual:** `pending.ts:25-40` compara `serverUrl` con `getServerUrl()` y la edad (`0 ≤ age ≤ 600 000 ms`, también rechaza un `createdAt` futuro); JSON corrupto o con otra forma → `null`.
- **Borrado antes de cualquier petición:** `takePendingLogin` hace `removeItem` de forma síncrona antes de parsear (`pending.ts:26-27`) y `app-url-handler.tsx:49-51` lo llama antes del `await exchange(...)`. Así no queda ni tras éxito, ni tras fallo, ni con `?error=`.
- **Enlaces malformados:** `parseAppLink` va antes que `takePendingLogin` (`app-url-handler.tsx:44-49`), así que un enlace inválido vuelve sin tocar el almacenamiento. La validación (`app-link.ts:36-47`) exige `com.ikrive.app:`, host `oidc` exacto (sin puerto ni credenciales), ruta vacía o `/`, ningún `#` y exactamente un parámetro.
- **`/app-login`:** solo un `<a href>` (sin `goTo`, `location` ni `window.open`). El `code` solo llega al `href` tras pasar `^[A-Za-z0-9_-]{1,256}$` y se serializa con `URLSearchParams`. El `error` se normaliza con `toOidcErrorCode` y el texto sale de i18n, sin reflejar nada. Sin fragmento válido no hay enlace. No hace peticiones (el test usa `mockApi({})`).
- **Redirecciones abiertas:** no hay ninguna. `goTo` solo recibe la constante `/api/auth/oidc/login` o la `url` de `POST /api/auth/oidc/link` del propio servidor (contrato: el destino lo fija el servidor). El canje navega a `/` o a `/login` con un código normalizado, y ninguna ruta lee un destino del query.
- **Módulos nativos:** `lib/native-browser` y `lib/native-app-url` solo se cargan con `import()`: `start-login.ts:26`, tras `isNativeApp()`, y `app-url-handler.tsx:61`, componente montado solo con `isNativeApp()` en `__root.tsx`. Ningún import estático fuera de sus tests. Los dos módulos y `@capacitor/browser` están en `NATIVE_ONLY_MODULES`.
- **API:** `git diff -- apps/api/src packages docker` vacío.

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
1. R16, «antes de cualquier petición»: ningún test comprueba que `ikrive.oidcPending` ya no exista *en el momento* de la petición de canje, solo después. El orden lo garantizan el código (`takePendingLogin` síncrono antes del `await`) y `pending.test.ts`. Si se quiere blindar ante refactors, bastaría con afirmar `localStorage.getItem(PENDING_KEY) === null` dentro del handler de `POST /auth/oidc/exchange` en `app-url-handler.test.tsx`.
2. `parseAppLink` depende de que el `URL` del WebView parsee el host de un esquema no especial (`com.ikrive.app://oidc`). Chromium lo hace así desde que adoptó el parseo WHATWG de URLs no especiales (versión 130 aprox.). Con un WebView anterior, `host` sale vacío y el enlace se ignoraría: falla de forma segura, pero el login de la app no terminaría. Conviene comprobarlo en la prueba manual de #93 con el WebView del dispositivo.
3. Una URL de lanzamiento antigua que se reentrega (`getLaunchUrl` tras recargar el WebView) cuando ya hay *otro* login pendiente gastaría ese verifier nuevo y mostraría `flow_expired`. No es un fallo de seguridad (el código viejo ya no vale) y es poco probable. Solo se menciona como matiz del riesgo de D4.
4. Las capturas de T18 están en el scratchpad (`/tmp/claude-1000/-home-alvaro-dev-personal-ikrive/2f0f5098-a3d3-4a27-b27e-01140a64b970/scratchpad/oidc-login-web-CG00V8/shots/`), fuera del repo: se pierden al reiniciar. Si se quieren conservar, hay que copiarlas antes del merge.
5. Desviaciones del informe aceptables y bien razonadas: `authRequest` en lugar de `api.get/post` para los endpoints de Better Auth (para conservar el status 503), `useQuery` en lugar de `Suspense` en la tarjeta de Ajustes y el efecto de `/login` que también reacciona a un `oidc_error` con la página ya montada (lo necesita el `AppUrlHandler`).
6. No se ha probado en un dispositivo ni con un IdP real; según el spec, eso queda para #93.

## Cambios requeridos
Ninguno.

## Segunda revisión (tras Gate 2)

**Veredicto:** APPROVED

Solo se han revisado los cambios de la sección «Cambios tras Gate 2» de `progress/impl_oidc-login-web.md` (avisos 1 y 2). Los dos ficheros de test pasan en una sola pasada (`vitest run app-link.test.ts app-url-handler.test.tsx`: 43 tests en verde). No he repetido `pnpm harness --full`: el leader indica que ya está en verde (web 986).

### `parseAppLink` sin `new URL()` (aviso 2, R14)
- `app-link.ts:40-46`: el texto tiene que empezar exactamente por `com.ikrive.app://oidc`, no puede contener ningún `#` y tras el prefijo solo puede venir `?` o `/?`. Después se aplica el mismo `parseParams` de antes: exactamente una entrada, `code` que cumpla `^[A-Za-z0-9_-]{1,256}$` o `error` normalizado. Se mantienen las reglas de R14.
- Nada de lo que antes se rechazaba pasa ahora. Lo he comprobado con la misma lógica en Node: un puerto (`oidc:80`, `oidc:80/`), credenciales, otro host o uno más largo (`oidcx`, `oidc.evil.com`), una ruta (`/login`, `//`), `;`, `\`, un salto de línea o un espacio antes o después del prefijo, `%3F` o `/%3F` en la ruta, `%23` en el valor, `code%3Dabc`, `a+b`, `abc%20`, `abc%00`, `abc?x`, un fragmento vacío o con contenido, varios parámetros y una query vacía. Todo devuelve `null`. El nuevo parser es igual de estricto o más que el anterior, porque `URL` quitaba los espacios de los extremos y los tabuladores o saltos de línea internos.
- Siguen aceptándose dos casos, igual que antes, porque `URLSearchParams` les da el mismo resultado: `?co%64e=abc` (nombre codificado) y `?&code=abc&` (separadores vacíos). En los dos sale un único `code` válido, así que no rompen R14 ni dan ninguna ventaja a un atacante.
- Rechazar el esquema en mayúsculas es aceptable. En Android el `<data android:scheme>` del intent filter distingue mayúsculas y minúsculas y se declara en minúsculas, así que un `COM.IKRIVE.APP://` ni siquiera abriría la app. Un rechazo de más falla de forma segura.
- Tests: `app-link.test.ts` › `rejects other links` tiene 25 casos, entre ellos los 10 nuevos. `does not rely on the URL parser of the WebView` cambia `URL` por uno que lanza al construirse y comprueba que se aceptan los enlaces válidos y se rechazan `oidcx`, el puerto y las credenciales. Así queda probado que ya no depende del `URL` del WebView.

### Verifier ya borrado en el momento del canje (aviso 1, R16)
- `app-url-handler.test.tsx:44-52`: el handler de `POST /auth/oidc/exchange` lee `localStorage.getItem(PENDING_KEY)` dentro de la propia petición. `exchanges the code with the pending verifier` (l. 95) y los tres casos de `deletes the verifier when the exchange fails` (l. 126) comprueban `pendingAtExchange` `toEqual([null])`. Con esto queda probado a la vez que hubo exactamente un canje y que en ese momento el verifier ya estaba borrado. Cumple R16, «antes de cualquier petición».

### Alcance
El cambio solo toca `app-link.ts`, `app-link.test.ts` y `app-url-handler.test.tsx`, como dice el informe. No hay `any`, `@ts-ignore`, `console.log` ni TODOs nuevos.

### Hallazgos
Ninguno.

### Avisos para el humano (no bloquean)
- El aviso 2 original queda resuelto en el código. Aun así, conviene probar el enlace de vuelta con el WebView real del dispositivo en la prueba manual de #93.

### Cambios requeridos
Ninguno.
