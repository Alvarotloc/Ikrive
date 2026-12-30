# Implementación: security-dependency-updates (#141)

Los cuatro paquetes quedan sin avisos en `pnpm audit` y un error inesperado en el callback de OIDC vuelve a registrarse sin la query. No se ha cambiado ninguna aserción existente. Falta `pnpm harness --full`, que lanza el leader.

## Versiones

| Paquete | Antes | Después | Cómo |
|---|---|---|---|
| better-auth (`apps/api` y `apps/web`) | 1.7.7 | 1.7.16 | Versión exacta en los dos `package.json` |
| es-toolkit (por recharts) | 1.53.0 | 1.54.0 | Override nuevo `es-toolkit@1: ^1.53.1` |
| tar (por `@capacitor/cli`) | 8.0.4 | 8.2.3 | Override `tar@7: ^8.2.1` |
| minimatch 11 (por glob) | 11.0.10 | 11.0.31 | Override `minimatch@11: ^11.0.25` |

En `pnpm-lock.yaml` solo cambian esos paquetes y sus dependencias: `@better-auth/*`, `@better-auth/utils` 0.5.1, `@better-fetch/fetch` 1.3.3, better-call 1.4.5, `brace-expansion` 5.1.6 y `@isaacs/nonrecursive-glob-match` 1.1.14. Desaparece `@opentelemetry/semantic-conventions`.

**Por qué better-auth 1.7.16:** es la primera versión corregida. De 1.7.17 a 1.7.32 hay más cambios de comportamiento (borrado de verificaciones caducadas, validación del esquema, revocación de sesiones) que esta feature no necesita, y el registro de errores del router es igual en 1.7.32, así que subir más no evitaba el arreglo.

## Causa y arreglo

Con 1.7.7, `onAPIError.onError` registraba el error ya filtrado y lanzaba un `APIError` para que el router no lo escribiera. Con 1.7.16, better-auth captura lo que lanza ese hook, y el error se escribía por tres vías:

1. Nuestro `onError`: filtrado, correcto.
2. El logger de better-auth, `onAPIError.onError threw`: una entrada de más.
3. `console.error('# SERVER_ERROR: ', error)` en el router de better-call, sin pasar por el logger: **aquí salían `code`, `state` y el resto de la query**.

Ahora `onAPIError.throw: true` hace que el router relance el error, y `handleAuthRequest` lo registra una sola vez con el filtro de siempre y responde el mismo 500 (`null` en JSON). Las vías 2 y 3 ya no se alcanzan.

`Failed to validate authorization code` es un texto fijo nuevo de 1.7.16 y se añade a los que se pueden mostrar. Hoy no debería salir: nuestro proveedor captura ese error antes.

## Archivos

| Archivo | Cambio |
|---|---|
| `apps/api/package.json`, `apps/web/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` | Versiones |
| `apps/api/src/auth.ts` | `handleAuthRequest` y `onAPIError.throw` en lugar de `onAuthError` |
| `apps/api/src/plugins/auth.ts` | El puente llama a `handleAuthRequest` |
| `apps/api/src/lib/logging.ts` | Texto fijo nuevo y comentarios |
| `apps/api/test/auth-console.test.ts` | 4 casos nuevos |
| `CHANGELOG.md`, `progress/current.md` | Documentación |

## Acceptance → test

**AC** es `apps/api/test/auth-console.test.ts`.

| Criterio | Comprobación |
|---|---|
| 1. Versiones sin alertas | `pnpm audit` y `pnpm why -r` (abajo) |
| 2. El callback no deja la query en el log | AC › `hides an unexpected error with the query` (2 casos, sin cambios) y `writes an unexpected error once and without the query` (4 nuevos: causa, errores internos y propiedades anidadas; stack; objeto lanzado; texto lanzado) |
| 3. Se registran los errores de las demás rutas, sin duplicar | AC › `keeps the unexpected errors of the other auth routes` (con y sin OIDC, sin cambios) |
| 4. Login, OIDC, restablecimiento y sesión de la app | Suites de autenticación (abajo) y AC › `answers an unexpected error as before` |
| 5. `pnpm harness --full` | **Pendiente del leader** |

## Verificación

- Con 1.7.16 y el código anterior, AC falla en 8 tests: los 4 conocidos y los 4 nuevos. Con el arreglo pasan los 37.
- API, un archivo cada vez con `--maxWorkers=4`, todos en verde: auth, logging, password-reset, change-password, wrong-password, mobile-auth, oidc-flow, oidc-link, oidc-app, oidc-accounts, oidc-provider, oidc-discovery, oidc-concurrency, oidc-turn, oidc-turn-waits, rate-limit, disabled-paths, account-migration, api-tokens, auth-config, admin-users y setup.
- Web, igual, en verde: login-page, register-page, reset-password-page, forgot-password-page y use-logout.
- `pnpm lint`, `pnpm typecheck` y `pnpm harness` (sin `--full`): en verde.
- `pnpm audit`: de 17 avisos a 3, ninguno de los cuatro paquetes. Quedan parse5 (alta) y esbuild (media y baja), fuera de alcance.
- `pnpm why -r`: una sola versión de better-auth, es-toolkit y tar. De minimatch quedan 11.0.31 y 5.1.9 (por `vite-plugin-pwa`); la 5.1.9 ya estaba y no tiene avisos.
- tar 8.2.3, cargado desde `@capacitor/cli`, crea y extrae un `.tgz`.
- **Sin ejecutar:** `pnpm build` (es-toolkit y minimatch llegan al build web), `pnpm test:e2e`, la imagen Docker (`docs/verification.md` la pide al tocar dependencias) y `cap sync`.

## Cambios de better-auth entre 1.7.7 y 1.7.16

Revisado comparando el código publicado de better-auth, su core y el adaptador de Drizzle en lo que usa la app. No he revisado los plugins que no usamos ni el generador de migraciones de better-auth, que la app tampoco usa.

- **Esquema de BD:** la definición de tablas es idéntica. No hace falta migración.
- **Restablecer la contraseña:** el token se consume justo antes de guardar la contraseña, y las sesiones se borran antes de guardarla, no después.
- **OIDC:** el intercambio del código pasa a otro módulo con las mismas comprobaciones. La nueva comprobación de sesión al vincular no se aplica a nuestro flujo, que ya comprueba la suya.
- **Sesión por token:** el código del plugin `bearer` no cambia. Los cambios en el guardado de sesiones son para `secondaryStorage`, que no usamos.
- **Cliente web (React):** sin cambios de comportamiento salvo en la detección de *prototype pollution* al leer JSON.

## Dudas y riesgos

- Un `APIError` 500 lanzado por un hook previo o un middleware se responde igual, pero ya no lo registramos nosotros. El único caso que he encontrado en nuestra configuración es un fallo al evaluar un hook, y better-auth ya registra el error original.
- Un fallo de better-auth fuera de su router (por ejemplo, al validar el esquema) respondía con el `problem+json` de Fastify; ahora responde el 500 con `null` y se registra en el log de better-auth.
