# Review — #104 wrong-password-test

**Veredicto:** APPROVED

`sdd: false`: se revisa contra los `acceptance`. Mutaciones y mediciones hechas en una copia del repo en el scratchpad; `sha1sum` de `apps/`, `packages/` y `docker/` (sin `node_modules`) idéntico antes y después.

## Trazabilidad acceptance ↔ tests

Todo en `apps/api/test/wrong-password.test.ts`.

- A1: [x] `:50` › `is rejected and starts no session: *` (401, cuerpo exacto, sin `set-cookie`, sin `set-auth-token`, filas de `user`/`account`/`session` iguales; antes, control positivo con 200 y token)
- A2: [x] `:70` › `does not prevent signing in afterwards…` (200, 2 sesiones, cookie y bearer válidos en `/api/me`)
- A3: [x] Reproducido con toda la suite de la API: **13 fallan, 682 pasan**; los 13 son los del fichero nuevo. Aserciones `:61`, `:72` (200 ≠ 401) y `:107`, `:129` (200 ≠ 400), como dice el informe. Sin mutar, 695 pasan.
- A4: [x] Cambio de contraseña (4 casos) y `/verify-password` (4 casos); los demás, justificados (abajo)
- A5: [x] `pnpm harness --full` ejecutado por mí: exit 0 (shared 328, db 3, api 695, web 880, e2e unitarios 6)

## Comprobaciones independientes

**Las aserciones pueden fallar** (mutaciones propias, solo el fichero nuevo):

| Mutación | Resultado |
|---|---|
| `set-cookie` en las respuestas de error | 12 fallan |
| `set-auth-token` en las respuestas de error | 12 fallan |
| Acepta cualquiera y disfraza el éxito de 401/400 | 9 fallan, por filas (`:67`, `:108`) y número de sesiones (`:73`) |
| Login fallido que crea una sesión | 5 fallan (`:67`, `:73`) |
| Cambio fallido que borra las sesiones | 4 fallan (`:108`) |
| `/verify-password` fallido que crea una sesión | 4 fallan (`:130`) |
| Bloqueo de la cuenta tras un login fallido | 5 fallan (`:77`, `:110`) |
| `verify: async () => false` | 13 fallan, en los controles positivos |

Dos de los límites que declara el informe quedan cubiertos: la aserción de filas de `/verify-password` y el login posterior al fallo sí detectan su mutación.

**Fallan por la contraseña:** cada test repite la misma petición con la correcta y exige 200; con `verify` siempre falso esos controles fallan.

**Endpoints** (Better Auth 1.7.7, better-call 1.4.0): grep propio de `password.verify`, `validatePassword`, `checkPassword` y `verifyPassword`: coincide con la tabla. Barrido dinámico propio, sin OIDC, de las rutas de `auth.api` con cuatro cuerpos por ruta y un espía en `verify`: solo `/sign-in/email`, `/change-password` y `/verify-password`. Con OIDC no he repetido el barrido; `oidcPlugin` no llama a ninguna de esas funciones (grep).

**`/verify-password` es accesible por HTTP:** confirmado. `better-call/dist/router.mjs:22` solo mira `SERVER_ONLY`; `scope` no se usa en better-call. `/delete-user` responde 404 antes de verificar (`update-user.mjs`): confirmado.

**Rate limit de `/verify-password`: medido y confirmado, con un matiz.** Código de la rama sin mutar, `NODE_ENV=production`, HTTP real, scrypt real, desde `src/server.ts`; un cliente que espera 10 s al recibir 429, durante unos 58 s:

| Endpoint | Intentos de contraseña evaluados | Ráfagas | Quién corta |
|---|---|---|---|
| `/verify-password`, con `X-Forwarded-For` fija (proxy) | 298 | 100, 100, 98 | Better Auth a los 100; después Fastify (429 `problem+json`) |
| `/verify-password`, sin `X-Forwarded-For` | 297 | 100, 100, 97 | igual |
| `/change-password`, con `X-Forwarded-For` fija | 18 | 3 × 6 | Better Auth |

- El informe acierta en los 100 por ráfaga y en que es más rápido que `/change-password`; **omite el límite global de Fastify** (`app.ts`, 300/min por IP, todas las rutas de API), que es el que manda de forma sostenida. Unas 16 veces más intentos por minuto que `/change-password`.
- No medido: rotación de `X-Forwarded-For`. `trustProxy: true` y Better Auth la usan como IP del cliente, así que un proxy que no la sobrescriba anularía los dos límites; `docs/self-hosting.md` ya lo advierte. No es propio de este endpoint.
- Exige una sesión válida: es anterior a esta feature y no la bloquea.

## Tasks
- No aplica (`sdd: false`).

## Checkpoints
- C1: [x] arnés en verde, una feature activa, rama correcta
- C2: no aplica (`sdd: false`)
- C3: [x] `git diff main` solo toca `feature_list.json` y `progress/current.md`; sin seguimiento, el test y el informe. Sin código de producción ni restos de mutaciones en `apps/api/src`; sin ficheros temporales en `apps/api/test`
- C4: [x] sin cambios de arquitectura
- C5: [x] sin `any`, `@ts-ignore`, `console.log` ni TODOs
- C6: [x] harness en verde; SQLite en memoria, sin mocks; sin UI
- C7: [x] `impl_*.md` y `current.md` presentes; `docs/PLAN.md` no requiere cambios

## Hallazgos
Ninguno que bloquee.

## Avisos para el humano (no bloquean)
- Decisión pendiente: limitar `/verify-password` (`rateLimit.customRules`) o cerrarlo (`disabledPaths`), en otra feature. Si se cierra: `disabledPaths` solo se define con OIDC (`OIDC_OPTIONS`), así que hay que añadirlo también sin OIDC, y los 4 tests de `/verify-password` de este fichero pasarán a fallar y habrá que cambiarlos.
- El informe podría añadir el límite de 300/min de Fastify a su observación final.

## Incidencia durante la revisión
- Para parar mi servidor de medición lancé `pkill -f client.mjs; pkill -f "src/server.ts"`. El segundo patrón era demasiado amplio: habría alcanzado también un `pnpm dev`. No llegó a ejecutarse: el primero mató la propia shell (exit 144) y mi servidor, que cumplía el segundo patrón, seguía vivo después. El primero habría matado cualquier otro proceso con `client.mjs` en su línea de órdenes; no hice un listado previo, así que no puedo descartarlo. Después paré los míos por PID, comprobando su directorio.
- La primera medición coincidió en el tiempo con mutaciones sobre la misma copia y se descartó entera; los números de arriba son de la segunda, con `auth.ts` y `plugins/auth.ts` comparados con `cmp` antes de arrancar.

## Cambios requeridos
Ninguno.
