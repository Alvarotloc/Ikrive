# Review — #107 verify-password-disabled

**Veredicto:** APPROVED

Todas las mediciones son propias. Las mutaciones se hicieron en una copia en el scratchpad; los servidores reales, con `src/server.ts` y `NODE_ENV=production`, scrypt de coste real y un contador cargado antes que Better Auth (BA). `main` es el mismo servidor con el `auth.ts` de `main`.

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/api/test/wrong-password.test.ts` › `closed password verification › answers 404 without verifying: *` (6: OIDC sí/no × cookie, Bearer, sin sesión; contraseña correcta y 4 incorrectas; 404, `text/plain`, cuerpo `Not Found`, sin cookie ni token). Comprueba antes con `/api/me` que la sesión es válida.
- R2: [x] los mismos (0 `scrypt` y `authRows` iguales en la ruta). Para las grafías, ver aviso 1.
- R3: [x] `apps/api/test/disabled-paths.test.ts` › `spellings › closes every spelling of verify-password: *` (2; 48 peticiones por socket, 404 y 0 `scrypt`, control positivo).
- R4: [x] `closed paths › closes exactly these paths: with OIDC` (conjunto exacto de 7).
- R5: [x] `closed paths › closes exactly these paths: without OIDC` (conjunto exacto de 1).
- R6: [x] `password endpoints in use › keeps sign-in and change of password: *` (2) y los 9 tests sin tocar de `wrong-password.test.ts`.
- R7: [x] `pnpm harness --full`, ejecutado por mí: código 0 (api 703, web 880, shared 328, db 3, e2e unitarios 6).

## Tasks
- T1..T9: [x]

## Comprobaciones independientes

### Límite de #104 repetido
Servidor real. Intentos evaluados = llamadas a `scrypt`.

| Servidor | Patrón | Respuestas | Evaluados |
|---|---|---|---|
| `main`, sin OIDC | 4 ráfagas de 100 con 10,5 s de pausa | 300 × 400, 100 × 429 | **300** (reproduce #104) |
| rama, sin OIDC / con OIDC | el mismo | 300 × 404, 100 × 429 | **0 / 0** |
| `main`, sin OIDC | 60 s continuos, lento / rápido | 200 y 400 / 429 | 200 / 100 |
| rama, sin OIDC | 60 s continuos, lento / rápido | 300 × 404, resto 429 | **0 / 0** |
| rama, con OIDC | 60 s continuos, rápido | 300 × 404, resto 429 | **0** |

Control en los servidores de 60 s, incluidos los de la rama con y sin OIDC: login 200/401, cambio de contraseña 400/200, después la nueva 200 y la antigua 401. `scrypt` sí se cuenta ahí (8). Filas de `user`, `account` y `session` iguales antes y después de los intentos.

### Otras grafías, cabeceras, métodos y `BASE_URL`
- 10.262 peticiones por socket crudo, con y sin OIDC, con sesión y la contraseña correcta: 29 prefijos × 40 sufijos × variantes del nombre, los 256 bytes (crudos y con `%`) en varias posiciones, formas absolutas, 19 métodos, 24 cabeceras × 34 valores × 6 rutas, `X-Forwarded-Proto` y `X-Forwarded-Host` combinadas, tipos de contenido y cuerpos, HTTP/1.0 y 0.9, pipelining, chunked y CL+TE. **Rama: 0 `scrypt`, ninguna 2xx ni 5xx, filas iguales.** Control: en `main` las mismas verifican 1.740 veces.
- 30 valores de `BASE_URL`: con o sin barra, ruta, query, fragmento, `%61`, `%20`, `..`, `\`, mayúsculas, credenciales, `https`, espacios y la propia ruta como base. **Rama: 0 verificaciones en todos.** En `main` la ruta se verificaba en los 24 en los que la auth funciona, y en esos el login sigue respondiendo 200 en la rama; en los otros 6, toda la auth da 404 en ambas.
- Lectura de `normalizePathname` y del router de better-call: los dos parten de `new URL(request.url).pathname` y del mismo `basePath`; el primero solo quita además barras finales, así que cierra de más y nunca de menos.
- Los demás usos de `password.verify` en BA: `sign-in`, `change-password` (R6), `delete-user` (`deleteUser.enabled` no está activo: 404 antes de verificar) y los helpers de `utils/password.mjs`.

### Mutaciones (30; sin mutación, 21 pasan)
- Las de T8 fallan donde dice el informe: sin `DISABLED_PATHS` (10), solo con OIDC (5), solo sin OIDC (5), rutas sociales siempre (1), cada una de las 6 quitada (1), `/change-password` (8), `hooks.after` (10).
- **URL exacta:** fallan los 2 de T4 (11 grafías); pasan T3 y T5. Como dice el spec.
- **404 después de verificar:** `hooks.after` no llega a la aserción del espía (cierto lo que dice el informe). Con el 404 `Not Found` desde el puente caen 4 de T3 por `expected "cheapScrypt" to not be called` y los 2 de T4.
- Mías, todas detectadas: rutas sociales nunca; `/sign-in/email`, `/list-sessions` y `/ok` cerradas de más; cerrar por URL sin query, por subcadena, solo sin `X-Forwarded-Host`, solo con cookie, solo con el mismo host; 404 que además escribe en `session` (T3); 404 que verifica en segundo plano (T3 y T4).
- **Sobreviven dos:** escribir en `session` solo con una grafía no exacta (aviso 1), y quitar el `syncBuiltinESMExports()` posterior a `mockRestore()` (inocua: el export con nombre queda en el espía ya restaurado, que llama al original, y el siguiente `beforeEach` lo vuelve a sincronizar).

### Espía de `scrypt`
- Sin `syncBuiltinESMExports()` fallan los 8; sin `mockRestore()` fallan los 8 (el `afterEach`); sin enviar el cuerpo fallan los 2 de T4. No puede dar un 0 falso: el control positivo usa la misma app y el mismo espía y exige exactamente 1. BA importa `scrypt` de `node:crypto` (`@better-auth/utils/password.node.mjs`).
- No se filtra: cada fichero tiene su proceso o contexto y se restaura en `afterEach`. Orden aleatorio, 3 veces: 21 pasan. Con `--no-isolate`, un solo worker y orden aleatorio junto a otros 5 ficheros, solo falla un test de `setup.test.ts` que no toca `scrypt` (compara la función de las fuentes, que el setup redefine por fichero en ese modo); el proyecto no usa ese modo.

### Diff
- `wrong-password.test.ts`: quitados los imports y el `describe` sustituido, idéntico a `main` (comparado con `diff`).
- `listenRaw`: 48 combinaciones de método y cabeceras sin `body`, bytes enviados idénticos entre la versión antigua y la nueva.
- Web, móvil y APK (`main`, `v0.1.0`, `v0.2.0`, `v0.3.0`): `authClient` solo en `signIn.email`, `signUp.email` y `signOut`; ninguna aparición de la ruta en `apps/web`, `apps/mobile`, `packages`, `e2e` ni `docker`.

## Checkpoints
- C1: [x] · C2: [x] · C3: [x] · C4: [x] (sin dominio, BD ni web nuevos) · C5: [x] · C6: [x] (sin UI, sin capturas) · C7: [x]

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
1. **R2 en las grafías:** T4 cuenta `scrypt` pero no compara filas, y una mutación que escribe en `session` solo con una grafía no exacta pasa los 21 tests. No incumple el spec: R2 habla de «la ruta», y R3 y T4 piden para las grafías solo 404 sin verificar. El comportamiento es correcto (filas iguales tras las 10.262 peticiones). Se cerraría con un `authRows` antes y después del bucle de T4.
2. `design.md` dice que con `BASE_URL` en `/%61pi/auth` la ruta llegaba al endpoint con 401, sin sesión. Con una sesión iniciada bajo ese mismo prefijo, en `main` sí verificaba (200). Pasa igual con `/api/%61uth/`, `/api/auth/sub`, `/api/auth/verify-password` y `/api/auth/%20`. Todas quedan cerradas en la rama: solo es imprecisión del texto.
3. T5 recorre los endpoints del core, no los del plugin OIDC propio (`/oidc/login` y demás). Los ejercita `oidc-flow.test.ts`.
4. T4 cierra la app al final y no en un `finally`: si una aserción falla, el servidor queda escuchando hasta que acaba el worker. Solo afecta a una ejecución ya en rojo.

## Cambios requeridos
Ninguno.

---

# Segunda revisión (cambios de Gate 2: avisos 1, 2 y 4)

**Veredicto:** APPROVED

## Qué ha cambiado
Comparados todos los ficheros del repo, byte a byte, con la copia hecha en la primera revisión. Solo difieren `apps/api/test/disabled-paths.test.ts`, `specs/verify-password-disabled/design.md` y `progress/` (`impl_`, `review_`, `current.md`). Producción (`apps/api/src/`), `helpers.ts`, `wrong-password.test.ts`, `tasks.md` y `feature_list.json`: idénticos. Por eso siguen valiendo las mediciones en servidor real de la primera revisión, que no se repiten.

## Aviso 1 — filas en las grafías (R2): resuelto
`disabled-paths.test.ts:116` y `:131`. `before` se toma tras el registro y el control de `/api/me`, y se compara antes del login de control (que crearía otra sesión); exige 1 sesión para no comparar tablas vacías.
- La mutación que sobrevivía (escribir en `session` solo con una grafía no exacta) hace fallar los 2 de T4, y solo en `:131`, la comparación de filas. Igual con otras tres mías: escribir en `user`, escribir en `account` y borrar `session`. Escribir siempre en `session` falla ahora también en T4 (`:131`), además de en T3 (`:171`).

## Aviso 2 — `design.md`, párrafo «basePath»: resuelto
Los cinco valores (`/%61pi/auth`, `/api/%61uth/`, `/api/auth/sub`, `/api/auth/verify-password`, `/api/auth/%20`) son los medidos: en `main`, sin OIDC y con la sesión iniciada bajo el prefijo, 4 peticiones de 4 grafías bajo él verificaban la contraseña (200), ninguna fuera de él; en la rama, 0. El texto no afirma nada más, y solo cambia ese párrafo.

## Aviso 4 — cierre de la app: resuelto
`onTestFinished(() => app.close())` (`:109`), registrado justo al crear la app. Probado en la copia con un test posterior que intenta conectar a los dos puertos:

| Caso | Puertos | Errores que se ven |
|---|---|---|
| Sin fallo | cerrados los 2 | ninguno, pasa |
| Aserción falsa antes del bucle / tras el login de control | cerrados los 2 | la aserción |
| Aserción falsa y el cierre lanza | cerrados los 2 | los dos: la aserción y `close failed` |
| Sin fallo y el cierre lanza | cerrados los 2 | `close failed` (el test falla, no se oculta) |
| Control: sin `onTestFinished`, aserción falsa | **abiertos los 2** | la aserción |

Pedido un `finally`, `onTestFinished` lo mejora: un `finally` que lanza sustituye el error de la aserción.

## Mutaciones repetidas
Las 30 de la primera revisión, más las 3 nuevas. Cada una falla en los mismos tests que antes, salvo las dos que escriben filas, que ahora fallan también en T4. T8 completa, como pide el spec: URL exacta, los 2 de T4 (`:130`); 404 después de verificar, 4 de T3 por el espía (`:170`) y 2 de T4; `hooks.after`, 10. Solo sobrevive quitar el `syncBuiltinESMExports()` posterior a `mockRestore()`, que es inocua. Sin mutación, 21 pasan, también en orden aleatorio 3 veces.

## Verificación
`pnpm harness --full` ejecutado por mí: código 0 (api 703, web 880, shared 328, db 3, e2e unitarios 6). C1–C7: [x].

## Avisos para el humano (no bloquean)
1. Si una petición del bucle queda colgada (probado anunciando un cuerpo que no se envía), `app.close()` espera a esa conexión: cada test tarda 15 s (5 s del test y 10 s del cierre) y Vitest informa de los dos errores. Solo en una ejecución ya en rojo.
2. Sigue el aviso 3 de la primera revisión (T5 no recorre los endpoints del plugin OIDC), que no se pidió cambiar.

## Cambios requeridos
Ninguno.
