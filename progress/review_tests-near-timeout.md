# Review — #102 tests-near-timeout

**Veredicto:** APPROVED

Revisado el diff completo (sin commitear). «Ejecutado» = hecho por mí en copias de `main` y de la rama en el scratchpad (`review102/{old,new}`); «leído» = solo inspección. Sin cambios en producción, timeouts, `retry`, skips, paralelismo ni aserciones quitadas (leído en el diff).

## Acceptance ↔ evidencia

- A1 (medición, causas, lista > 1,5 s): [x] en `impl_tests-near-timeout.md`. Mis medidas coinciden (77 → 22 tests que superan 1,5 s en alguna de 10 ejecuciones; el informe dice 93 → 22).
- A2 (los dos tests, < 1,5 s, conservan lo que comprueban): [x] «saves the reminder hour» 596–1167 ms (main 2395–4201); «rate limits the report» 189–433 ms (main 2029–3794). Ver «Criterio de 1,5 s».
- A3 (arreglo en el helper común): [x] `setup.ts` web y API, `render-app.tsx`. Los arreglos por test (PDF, SPA, estadísticas) tienen causa propia.
- A4 (10 + 5): [x] repetido por mí, tabla abajo; el informe documenta las suyas.
- A5 (`pnpm harness --full`): [x] ejecutado en el repo, verde (api 682, web 880, shared 328, db 3, mobile 31).

## Mediciones propias (API y web a la vez, 28 hilos, main y rama intercaladas, sin solaparse)

| Lote | main | rama |
|---|---|---|
| 10 normales | 10/10 verdes; test más lento 4201 ms | 10/10; más lento 2614 ms |
| 5 con 14 procesos | 4/5 (la 2 falla por timeout en «saves the reminder hour»); más lento 5170 | 5/5; más lento 2652 |
| 3 con 56 procesos (extra) | 0/3 (2, 3 y 4 timeouts) | 3/3; más lento 3396 |

Coste total de la suite (normal): tiempo de pared ~26 → ~20 s; CPU API ~248 → ~187 s, web ~356 → ~318 s; suma de duraciones de los tests 534 → 303 s. Con 14 procesos, pared ~32,5 → ~26 s. **No hay coste trasladado que empeore el total.** Con carga, «saves the reminder hour» llegó a 1578 ms (el criterio es con carga normal).

### Criterio de 1,5 s (¿cumple o esquiva?)

Ejecutado: variante con solo la reducción de trabajo (setups nuevos, pero `render-app.tsx` y estadísticas de `main`), 5 ejecuciones: «saves the reminder hour» **3041–3571 ms**. Es decir, en ese test casi toda la bajada (3,6 → 3,1 → 0,7 s) viene de **mover** el arranque en frío fuera del tiempo medido, no de reducirlo; el informe lo dice, pero lo reparte de forma más favorable de lo que sale aquí. En «rate limits the report» toda la bajada es reducción (190–481 ms en la variante).

Lo doy por **cumplido, no esquivado**: no se cambia el límite, lo movido (importar chunks, primera compilación) no es lo que prueban los tests, ya no puede agotar los 5 s, y con 56 procesos la rama pasa donde `main` falla siempre. Además el chunk-loading dentro del test venía de #94. El coste sigue existiendo: la CPU de la variante y la de la rama es prácticamente igual.

## Comprobaciones

1. **`apps/api/test/setup.ts`** (ejecutado). `promisify(scrypt)` con y sin opciones, `r: 16`: correctos con N=16. Sin callback lanza el mismo `TypeError` que Node; con `cost` lanza (N y cost incompatibles): ruidoso. Al generar un informe real, 396 inflados: todos con los mismos bytes que `tiny-inflate` y tamaño exacto del destino. Difiere fuera de ese caso: destino mayor → devuelve los ceros sobrantes en vez de recortar; destino menor → lanza en vez de truncar. Datos corruptos: ambos lanzan. Quitar `crypto.scrypt = …`, `syncBuiltinESMExports`, la entrada de `require.cache`, `setupFiles` o la descompresión: `setup.test.ts` falla en los cinco. Ningún test depende del coste (grep: nadie usa scrypt).
2. **`reports.test.ts`** (ejecutado). Límite 9, 11, quitado, ventana de 1 ms y generador no llamado: el test falla (este último en `main` no lo detectaba). El mock se restaura: 22/22 en orden y con 4 semillas aleatorias.
3. **`render-app.tsx`** (ejecutado). Sonda tras importarlo frente a no importarlo: sin DOM, timers, `sessionStorage`, atributos, stubs ni rutas sin simular; mismo `DataSource`, idioma, historial y `claimRestoreRun`. Solo quedan 3 listeners de `user-event` en `document` (leído: los mismos tras cualquier test que lo use), `window.__TSR_ROUTER__` y `ikrive.locale` borrado (en `main` el primer test lo veía y los demás no). Los flags `loaded` de los `vi.mock` nunca se reinician: «native in web», botón atrás y recordatorios siguen fallando al mutarlos. `--sequence.shuffle` con 4 semillas: API todo verde; en web fallan **exactamente los mismos tests** en `main` y en la rama (dependencia del orden anterior). Los 13 ficheros, estadísticas y los setups, en solitario: verdes.
   - Fichero que simula `fetch` con `stubGlobal` en `vi.hoisted` antes de importarlo: pierde el stub (ejecutado). Con `MODE=native` antes: arranca en la bienvenida y pasa. Ningún fichero lo hace hoy.
4. **Sonner** (ejecutado): 3,8× por `getComputedStyle` (0,21 → 0,80 ms) y 3,2× por `getAllByRole`: el «3,5 veces» es correcto. El filtro solo casa con la hoja de Sonner (leído/grep). No hay tests que dependan de su CSS. Si se deja la hoja, `setup.test.tsx` falla.
5. **`rate-limit.test.ts`**: mismas 1280 peticiones y aserciones; mutaciones de `/`, `/assets`, todo y fallback: mismos tests en rojo que en `main`. **Estadísticas**: el `beforeAll` sí dibuja (9 superficies y 6 paths, igual que dentro del test).
6. **Mutaciones sin detectar** (ejecutado). «Cualquier contraseña» es **real y anterior**: 0 fallos en las 680 de `main` y en las 682 de la rama. «Limitar por `/vehicles`» es **equivalente**: el fallback no es una ruta, no pasa por el limitador; si se limita de verdad (`setNotFoundHandler` con `preHandler` y `allowList: []`) fallan 2 tests en ambas.
7. **Mutaciones propias**: 33 (25 de producción en ambas copias y 8 de los setups); ninguna se detecta en `main` y no en la rama. Si la sección de estadísticas no renderiza, ahora cae el fichero entero en el `beforeAll` en vez de sus 9 tests.

## Tasks
- No aplica (`sdd: false`).

## Checkpoints
- C1: [x]
- C2: no aplica (`sdd: false`)
- C3: [x] solo tests, helpers, config de tests, CONTRIBUTING y progress
- C4: [x] no hay código de producción
- C5: [x]
- C6: [x] sin UI
- C7: [x]

## Hallazgos
Ninguno que bloquee.

## Avisos para el humano (no bloquean)
1. `apps/api/test/setup.ts:35` — «like the module it replaces» solo vale con el tamaño exacto (ver 1). Las fuentes siempre lo cumplen.
2. `CONTRIBUTING.md` (párrafo de API) — «ese hash era casi todo su tiempo»: es casi todo el de preparar la app (56 ms de ~75), no el del test. El resto de los párrafos es exacto; no menciona que `render-app` deshace los stubs globales previos a su import.
3. `apps/web/src/test/render-app.tsx:73` y `vehicle-stats-section.test.tsx:105` — las esperas del arranque usan el timeout de 1 s de `findBy*`; si expiran cae el fichero entero, no un test. No ocurrió en ninguna ejecución, ni con 56 procesos.
4. La API no tiene un test de contraseña incorrecta (anterior a esta rama): candidata a feature.
5. En orden aleatorio fallan entre 4 y 9 tests de web, también en `main`.
6. No verificado en la CI.

Procesos de carga: muertos; `pgrep` vacío al acabar.

## Cambios requeridos
Ninguno.
