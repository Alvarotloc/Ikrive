# Tasks — api-request-hardening

Tests en `apps/api/test/`. Los de grafías van por socket con `listenRaw` (`inject` normaliza la ruta).

- [x] T1 — `isApiRoute` en `src/lib/http.ts` y aviso en el comentario de `isApiRequest`; usarla en la `allowList` de `src/app.ts`. Cubre: R1, R2, R3, R4, R5.
- [x] T2 — Test `counts every spelling that reaches an endpoint` en `rate-limit.test.ts`: por socket, cada grafía del design que llega a una ruta (codificada, `..`, `\`, forma absoluta, `HEAD`; health, auth, calendario) descuenta 1 de `x-ratelimit-remaining` en un único contador. Cubre: R1.
- [x] T3 — Test `answers 429 past the maximum whatever the spelling` en `rate-limit.test.ts`: 300 peticiones por socket alternando grafías y 429 `problem+json` en la 301 con cada una, incluida `/%61pi/auth/../../api/auth/get-session`. Cubre: R1.
- [x] T4 — Test `applies the limit of a route whatever the spelling` en `rate-limit.test.ts`: informe público y PDF del informe de venta, 10 y después 429, mezclando grafías. Cubre: R2.
- [x] T5 — Test `keeps the SPA free whatever the spelling` en `rate-limit.test.ts`: por socket, `/`, `/assets/app.js`, `/assets/%61pp.js`, forma absoluta y `/vehicles/1` sin `x-ratelimit-*` y con 200 con la API agotada. Los tests existentes de estáticos pasan sin cambios. Cubre: R3.
- [x] T6 — Test `gives CORS only to the URL as written` en `mobile-auth.test.ts`: por socket, petición y preflight normales con CORS; codificada y absoluta, sin CORS. Cubre: R4.
- [x] T7 — Test `keeps the answer of the requests without a route` en `static-spa.test.ts`: por socket, `/api/nope` 404 `problem+json`; `/%61pi/nope` y `//api/health`, la SPA. Cubre: R5.
- [x] T8 — `escapeControl` y la rama no OIDC de `writeAuthLog` en `src/lib/logging.ts`. Cubre: R6, R9, R11.
- [x] T9 — Test `escapes what cannot be seen` en `logging.test.ts`: `escapeControl` con CR, LF, tabulador, ESC, U+007F, U+0085, U+009B, U+2028, U+2029 y U+202E; texto normal, acentos y emoji simples intactos (los compuestos con U+200D, que es `Cf`, se escapan). Cubre: R6.
- [x] T10 — Test `writes one line per entry` en `logging.test.ts`: `writeAuthLog` con saltos en el mensaje, en una cadena, en un objeto y en un `Error` (mensaje, propiedad y `cause`), y `%s`/`%o` en el mensaje con argumentos: un solo argumento, sin caracteres crudos. Cubre: R6.
- [x] T11 — `onAuthError` fijo en `src/auth.ts`. Cubre: R7, R8, R11.
- [x] T12 — Test `does not let a value forge a line on the other auth routes` en `auth-console.test.ts`, con y sin OIDC, por socket: `callbackURL` en la query (LF, CRLF, ESC, U+0085, U+2028; también vía `/api/auth/callback/../sign-in/email`), `Origin` y `Referer` (tabulador, U+0085, U+009B), `Sec-Fetch-Dest`, y en el cuerpo las cuatro URL y `provider`. Afirma que cada entrada es una línea, sin caracteres crudos fuera del prefijo de BA y con el valor escapado visible. Cubre: R6, R9.
- [x] T13 — Comprobar que `keeps the log of the other auth routes` (`auth-console.test.ts`) pasa sin editarlo. Cubre: R9.
- [x] T14 — Adaptar `keeps the unexpected errors of the other auth routes` en `auth-console.test.ts` (decisión 8): una entrada, una línea, con tipo, mensaje y pila, sin `# SERVER_ERROR`; con un mensaje y una propiedad con saltos de línea, y sin registro para un error 4xx. Cubre: R7.
- [x] T15 — Test `answers an unexpected error as before` en `auth-console.test.ts`: login con error lanzado y login y alta sin la tabla `user`: 500, `content-type: application/json; charset=utf-8` y cuerpo `null`. Antes de escribir T11, ejecutarlo sobre el código sin cambiar y anotar el resultado en `progress/impl_api-request-hardening.md`. Cubre: R8.
- [x] T16 — Comprobar que pasan sin editarse los tests de `OIDC rate limit` (`rate-limit.test.ts`). Cubre: R10.
- [x] T17 — Comprobar que pasan sin editarse los tests de rutas OIDC de `auth-console.test.ts`, `logging.test.ts` y `oidc-flow.test.ts`, y que la rama OIDC de `writeAuthLog` no cambia en el diff. Cubre: R11.
- [x] T18 — Mutaciones fuera del repo: con `isApiRequest` en la `allowList` fallan T2–T4; sin `escapeControl`, T9, T10 y T12; con `onError` como getter, T14. Anotarlo en `progress/impl_api-request-hardening.md`. Cubre: R1, R2, R6, R7.
- [x] T19 — Ejecutar `pnpm harness --full` y `pnpm test:e2e`, y documentar trazabilidad en `progress/impl_api-request-hardening.md`. Cubre: R12.
