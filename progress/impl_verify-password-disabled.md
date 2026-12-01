# Implementación — verify-password-disabled (#107)

T1–T9 completas. Sin desviaciones de alcance.

## Cambios

- `apps/api/src/auth.ts`: `DISABLED_PATHS`; `disabledPaths` siempre definido; fuera `OIDC_OPTIONS` y su comentario.
- `apps/api/test/helpers.ts`: `body` opcional en `send`. Con `body` se añade `content-length`, porque Node no envía la longitud con GET, HEAD o DELETE. Sin `body`, las mismas cabeceras y ningún cuerpo, como antes.
- `apps/api/test/wrong-password.test.ts`: los 4 tests de `/verify-password` pasan a ser 6 (OIDC sí/no × cookie, Bearer, sin sesión). Fuera de ese `describe` solo cambian los imports.
- `apps/api/test/disabled-paths.test.ts` (nuevo): 6 tests. T4 envía 48 peticiones por socket y por modo; T5 recorre 30 endpoints (el 31.º, `setPassword`, no tiene ruta y el test lo comprueba).

## Trazabilidad

| R | Test |
|---|---|
| R1 | `wrong-password.test.ts` › closed password verification › answers 404 without verifying: * (6) |
| R2 | los mismos (0 `scrypt`, `authRows` iguales); `disabled-paths.test.ts` › spellings › closes every spelling of verify-password: * (0 `scrypt`) |
| R3 | `disabled-paths.test.ts` › spellings › closes every spelling of verify-password: * (2) |
| R4 | `disabled-paths.test.ts` › closed paths › closes exactly these paths: with OIDC |
| R5 | `disabled-paths.test.ts` › closed paths › closes exactly these paths: without OIDC |
| R6 | `disabled-paths.test.ts` › password endpoints in use › keeps sign-in and change of password: * (2); los demás de `wrong-password.test.ts` |
| R7 | `pnpm harness --full` |

## T7

Pasan sin editarse `oidc-flow.test.ts` (79), `auth-console.test.ts` (33) y los otros 9 de `wrong-password.test.ts`.

## T8 — Mutaciones

En una copia fuera del repo, ejecutando `wrong-password.test.ts` y `disabled-paths.test.ts`. Sin mutación: 21 pasan.

Abreviaturas de las aserciones: **[estado]** `expected 200 to be 404` (401 sin sesión), `wrong-password.test.ts:166`; **[grafías]** la lista de grafías mal cerradas no es `[]`, `disabled-paths.test.ts:125`; **[conjunto]** los cerrados no son los esperados, `disabled-paths.test.ts:181`.

| Mutación | Fallan | Aserción | ¿Lo esperado? |
|---|---|---|---|
| Sin `DISABLED_PATHS` | T3 (6), T4 (2), T5 (2) | [estado], [grafías] con 14, [conjunto] | Sí. Las 14 son justo las «Antes: Sí» del design |
| `/verify-password` solo con OIDC | T3 (3), T4, T5, los de sin OIDC | [estado], [grafías], [conjunto] | Sí |
| `/verify-password` solo sin OIDC | T3 (3), T4, T5, los de con OIDC | [estado], [grafías], [conjunto] | Sí |
| `DISABLED_SOCIAL_PATHS` también sin OIDC | T5 sin OIDC | [conjunto] | Sí |
| Quitar una de sus rutas con OIDC (las 6, una a una) | T5 con OIDC, en cada una | [conjunto] | Sí |
| 404 después de verificar, `hooks.after` (JSON) | T3 (6); también T4 (2) y T5 (2) | T3: con sesión, `content-type` (`:167`); sin sesión, [estado] con 401 | **A medias**, ver 1 |
| La misma, con el 404 `Not Found` de texto desde el puente (añadida por mí) | T3 (4: cookie y Bearer), T4 (2) | T3: `expected "cheapScrypt" to not be called`, `:170` | Sí, ver 1 |
| `/change-password` en `DISABLED_PATHS` | T6 (2); también T5 (2) y los 4 de cambio de `wrong-password.test.ts` | T6: `expected 404 to be 400` (`disabled-paths.test.ts:203`); los 4, lo mismo en `:38`; [conjunto] | Sí; T5 y los 4 no los citaba el spec |
| Cerrar solo la URL exacta (en el puente) | T4 (2) | [grafías] con 11 (las 14 menos la exacta y las 2 de `X-Forwarded-*`) | Sí: T3 y T5 pasan |

1. **`hooks.after` no demuestra el espía de T3.** El test falla, como pide el spec, pero por el tipo de contenido: un `APIError` de un hook sale en JSON y el test no llega a contar las llamadas a `scrypt`. Por eso añadí la variante que devuelve exactamente la misma respuesta que el cierre: ahí cae la aserción de `scrypt`. En ella los 2 casos sin sesión pasan, y es correcto: BA responde 401 sin verificar nada antes de que el puente lo cambie.

Comprobaciones añadidas, en la misma copia:

- Espía sin `syncBuiltinESMExports()` (no intercepta): fallan los 8 de T3 y T4 en el control positivo (`expected "cheapScrypt" to be called 1 times, but got 0 times`).
- `send` anuncia la longitud pero no envía el cuerpo: falla T4 (2).
- Espía restaurado: cada `afterEach` afirma que `crypto.scrypt` es el de antes. Con un test temporal tras los de T3, también el export con nombre es `cheapScrypt` y no un mock.

## Duraciones (ms; timeout 5000)

| Test | Suite de la API, 3 veces | Suite de la API en 2 CPU |
|---|---|---|
| grafías, con OIDC | 465 / 496 / 671 | 178 |
| grafías, sin OIDC | 213 / 268 / 246 | 73 |
| rutas cerradas, con OIDC | 157 / 180 / 184 | 52 |
| rutas cerradas, sin OIDC | 159 / 140 / 138 | 46 |

Los de T3: entre 56 y 140 (suite) y entre 20 y 36 (2 CPU). El peor de todos queda en el 13 % del timeout. Las 3 ejecuciones y la de 2 CPU: 703 pasan, 0 fallan.

## `pnpm harness --full`

`[OK] Arnés en verde` (código 0): lint, typecheck y test. api 703, web 880, shared 328, db 3, e2e 6. La feature no tiene UI: sin capturas.

## Desviaciones y límites

- Ninguna respecto al diseño.
- El código y los tests de T1–T6 se escribieron seguidos y se comprobaron juntos, no task a task.
- El typecheck falló una vez al escribir T3 (tipo de los parámetros de `it.each`); corregido antes de las mutaciones.
- La primera ejecución de las comprobaciones del espía no valió: `--silent <fichero>` tomó el fichero como valor de la opción y no hubo salida. Las cifras son de la repetición con `--silent=true`.
- T4 afirma 404 y 0 llamadas a `scrypt`, no qué capa responde (BA o Fastify); lo pide así R3.
- No se prueban las filas del design que no responden 404 (tabulador, byte no ASCII, `post` en minúsculas) ni las cabeceras `X-Original-URL` y similares: quedan fuera de T4.
- No se lanzó ningún proceso en segundo plano ni se paró ninguno.

## Cambios de Gate 2 (avisos 1 y 4 del reviewer)

Solo `apps/api/test/disabled-paths.test.ts`, test `spellings › closes every spelling of verify-password: *`:

- **Aviso 1:** `authRows` antes y después del bucle de grafías, antes del login de control. Afirma también que hay 1 sesión antes, para no comparar tablas vacías. R2 queda cubierto también en las grafías.
- **Aviso 4:** `onTestFinished(() => app.close())`, registrado al crear la app (cubre también un fallo en el registro o al escuchar), en lugar del `app.close()` final. Es el «equivalente» al `finally`: si el cierre falla dentro de un `finally`, su error sustituye al de la aserción; con `onTestFinished` Vitest informa de los dos.

El número de línea de T8 cambia en ese fichero; las cifras no: las mutaciones de la tabla de T8 y la añadida, repetidas con el test nuevo, dan los mismos fallos.

### Mutación que sobrevivía

En la copia: `auth.handler` responde igual (404), pero además modifica una tabla si la URL contiene `verify-password` y no es la exacta. Se ejecutan `wrong-password.test.ts` y `disabled-paths.test.ts`.

| Escribe en | Test anterior | Test nuevo |
|---|---|---|
| `session` (update) | 21 pasan | fallan los 2 de T4, por las filas (`:131`) |
| `session` (delete) | 21 pasan | igual |
| `user` | 21 pasan | igual |
| `account` | 21 pasan | igual |

Aserción en los cuatro: `expect(authRows(db)).toEqual(before)`. La primera fila de la tabla es la que pedía Gate 2; las otras tres son mías. Sin mutación, 21 pasan.

### Cierre con una aserción fallida

En la copia: se mete una aserción falsa en el test y otro test posterior, en el mismo worker, intenta conectar a los dos puertos (con y sin OIDC).

| Caso | Puertos | Error que se ve |
|---|---|---|
| Test anterior, fallo antes del bucle | abiertos los 2 | el de la aserción |
| Test nuevo, fallo antes del bucle | `ECONNREFUSED` los 2 | el de la aserción, con su línea |
| Test nuevo, fallo tras el login de control | `ECONNREFUSED` los 2 | el de la aserción, con su línea |
| Test nuevo, fallo antes del bucle y además falla el cierre (cierra y lanza) | `ECONNREFUSED` los 2 | los dos: la aserción y `close failed` |
| Test nuevo, sin fallo | `ECONNREFUSED` los 2 | — (pasa) |

### Verificación

`pnpm harness --full`: código 0, `[OK] Arnés en verde` (api 703, web 880, shared 328, db 3, e2e 6). Duración de los dos tests en la suite de la API, 3 veces (703 pasan): con OIDC 345 / 420 / 418 ms, sin OIDC 138 / 214 / 240 ms. Ningún proceso lanzado en segundo plano ni parado.
