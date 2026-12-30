# Review — #141 security-dependency-updates

**Veredicto:** APPROVED

`sdd: false`: se revisa contra `description` y `acceptance`. «Leído» = código instalado (better-auth 1.7.16, better-call 1.4.5) comparado con los paquetes publicados 1.7.7 y 1.4.0. «Ejecutado» = por mí. `pnpm harness --full` y `pnpm build` los ejecutó el leader; he visto el final de sus logs, los dos en verde.

## Trazabilidad acceptance ↔ comprobación

- A1 versiones: [x] Ejecutado `pnpm audit`: solo quedan parse5 8.0.1 (alta) y esbuild 0.18.20 y 0.27.7 (media y baja), fuera de alcance. better-auth es 1.7.16 en `apps/api` y `apps/web`; es-toolkit 1.54.0, tar 8.2.3, minimatch 11.0.31 (y 5.1.9, sin avisos).
- A2 el callback de OIDC no deja la query en el log: [x] `apps/api/test/auth-console.test.ts` › `hides an unexpected error with the query` (sin cambios) y `writes an unexpected error once and without the query` (4 casos: una sola entrada, ningún valor de la query, tampoco codificado). Ejecutado: 37 de 37. El diff del fichero solo añade líneas: ninguna aserción rebajada.
- A3 las demás rutas siguen registrando: [x] mismo fichero › `keeps the unexpected errors of the other auth routes`, sin cambios: exige una sola entrada, con tipo, mensaje y stack, y que no salga `# SERVER_ERROR`.
- A4 login, OIDC, restablecimiento y sesión de la app: [x] las suites de la API pasan en el harness del leader (67 ficheros, 1036 tests).
- A5 `pnpm harness --full`: [x] log del leader.

## Puntos pedidos

1. **Fugas:** ninguna encontrada. Con `throw: true`, `onError` relanza y el router sale por su `catch` interno antes de llegar a `console.error('# SERVER_ERROR: ')` y sin pasar por `onAPIError.onError threw`. El `catch` de `handleAuthRequest` está dentro de `withAuthLogging`, así que se aplica el filtro de OIDC. Entre 1.7.7 y 1.7.16 no hay escrituras directas nuevas a `console` en las rutas que usa la app. La que queda en el adaptador (`factory.mjs`, consulta alternativa de un join) ya estaba. `Failed to validate authorization code` es un literal: se puede mostrar.
2. **`APIError`:** respuesta idéntica. Relanzado o no, el router acaba en el mismo `toResponse(error)`, con las mismas cabeceras y cookies; el 302 (`FOUND`) vuelve antes de mirar `throw`. Los que lanza un endpoint ni llegan ahí: `dispatchAuthEndpoint` los convierte en respuesta. El 429 y los 404 de rutas cerradas salen de `onRequest`, que no cambia.
3. **`APIError` 500:** no incumple A3. Los de los endpoints nunca llegaban a nuestro `onError`, tampoco en 1.7.7, así que no se pierde nada. De los que llegan al router, el único 500 posible con nuestra configuración es el fallo de un `matcher` de un hook previo, y `dispatch.mjs` ya registra el error original por el logger, con nuestro filtro. Además, el único hook previo es el de `bearer`, cuyo `matcher` solo lee una cabecera.
4. **500 con `null` fuera del router:** aceptable. Es la respuesta que ya daba cualquier otro error inesperado de `/api/auth/*`, y se registra una vez. En el callback de OIDC mejora: antes el navegador recibía el `problem+json`; ahora el puente ve un 500 y redirige a `provider_error`.
5. **Rollback y turnos:** siguen bien. `runTurn` deshace el usuario y suelta el turno en un `finally`, sin mirar si hay respuesta o excepción. Un error dentro del router ya le llegaba como respuesta 500. Lo cubren `oidc-turn.test.ts` y `oidc-concurrency.test.ts` › `survives the unique index` y `keeps the answer and gives the turn back…`, en verde en el harness.
6. **Lockfile:** sin subidas ajenas. Solo cambian los cuatro paquetes y sus dependencias (`@better-auth/*`, `@better-fetch/fetch`, better-call, `brace-expansion`, `@isaacs/nonrecursive-glob-match`) y desaparece `@opentelemetry/semantic-conventions`.

## Checkpoints

- C1: [x] · C2: [x] no aplica (`sdd: false`) · C3: [x] · C4: [x] · C5: [x] · C6: [x] (sin UI) · C7: [x]

## Hallazgos bloqueantes

Ninguno.

## Avisos para el humano (no bloquean)

1. **Docker sin comprobar.** `docs/verification.md` (nivel 6) pide construir la imagen y mirar `/api/health` si se tocan dependencias. No lo he lanzado por el límite de CPU. El job `docker` de CI construye la imagen: conviene verlo en verde antes del merge.
2. Tampoco se han ejecutado `pnpm test:e2e` ni `cap sync` (tar llega por `@capacitor/cli`).
3. Siguen abiertos los avisos de parse5 (alta) y esbuild (media y baja): candidatos a otra feature.
4. Ningún test cubre un fallo de better-auth fuera de su router (punto 4). Lo he comprobado solo leyendo el código.
5. Al restablecer la contraseña, better-auth borra ahora las sesiones antes de guardar la nueva. Si ese guardado fallara, el usuario quedaría sin sesión y con la contraseña anterior. Es un cambio de la librería y el orden es más seguro.

## Cambios requeridos

Ninguno.
