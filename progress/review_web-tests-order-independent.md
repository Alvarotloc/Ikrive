# Review — #105 web-tests-order-independent

**Veredicto:** APPROVED

Feature `"sdd": false`: no hay spec. La reviso contra la `description` y los `acceptance` de `feature_list.json`, `CONTRIBUTING.md`, `docs/` y `CHECKPOINTS.md`. El diff son los cambios sin commitear de la rama `feat/web-tests-order-independent`. `git diff main...HEAD` sale vacío porque aún no hay commits en la rama.

## Trazabilidad acceptance ↔ evidencia

- A1 (lista de tests que fallan y del estado compartido que lo causa): [x] `progress/impl_web-tests-order-independent.md` › «Tests que fallaban en orden aleatorio». Hay tres causas, cada una con sus tests y la semilla que la saca a la luz: la caché del módulo mockeado (flag `loaded`), el store de toasts de Sonner y el singleton de i18n.
- A2 (10 semillas en verde sin saltar tests ni quitar aserciones): [x]
  - El informe anota 10 semillas, todas con 1020/1020.
  - Lo he comprobado yo con 2 semillas nuevas, `--maxWorkers=14` y de una en una: 4242 da 130 ficheros y 1020/1020; 8675309 da 130 ficheros y 1020/1020.
  - En el diff, todas las líneas `expect(...)` quitadas tienen su sustituta equivalente (`native.state.loaded` → `<x>.loaded`, con el mismo `toBe(false|true)`). No se quita ningún `it(`.
  - No se añade ningún `.skip`, `.only` ni `.todo`, y no queda ninguno en `apps/web/src`.
  - La suite pasa de 1014 a 1020 tests: los 6 nuevos.
- A3 (si la causa es común, el arreglo va en el helper o el setup común): [x] Las tres causas se arreglan en el código común: `apps/web/src/test/module-imports.ts` (`trackImports`) y `apps/web/src/test/setup.ts` (`toast.dismiss()` y vuelta a `es`). En los ficheros de test solo se adoptan esos cambios y se quitan los `afterEach` que ya sobraban.
- A4 (`pnpm harness --full` en verde): [x] Lo pasó el leader con `VITEST_MAX_WORKERS=14`. Yo no lo he repetido, por la restricción de CPU. `pnpm harness` (rápido) está en verde.

## Comprobación de que los helpers no ocultan fallos reales

He hecho experimentos en el scratchpad (`/tmp/claude-1000/s/089060615888/scratchpad/trackimports-av5xZz`), con configs de vitest propias que importan el código del repo sin tocar nada en `apps/`:

1. **`trackImports` no da falsos negativos.** El riesgo era que un `loaded === false` pasara aunque la app hubiera importado el módulo, porque estuviera en caché de un test anterior.
   - `probe.test.ts` llama a `@/lib/download` de verdad: nativo → `loaded` true; nativo otra vez → true; web → false; nativo → true. Pasan los 4.
   - `control.test.ts` es lo mismo con el patrón antiguo: un flag que se reinicia en `beforeEach`, pero sin `vi.doMock`. Fallan los tests 2 y 4: sin la nueva inscripción, el reimport no se detecta.
   - Conclusión: con `trackImports`, un import hecho desde el código de la app en cualquier test sí se detecta, así que los `loaded === false` de los tests «web» tienen sentido.
2. **Los tests nuevos de `setup.test.tsx` distinguen un setup bueno de uno roto.**
   - Copia de `setup.ts` sin `toast.dismiss()`: falla «shows no toast of an earlier test (second toast)» (se ven 2 toasts).
   - Copia sin la vuelta a `es`: falla «starts in Spanish… (second switch)» (`expected 'en' to be 'es'`).
3. **El orden de `setup.ts` es correcto.**
   - `cleanup()` va antes de `toast.dismiss()` y de la vuelta a `es`, así que nada montado puede volver a cambiar el idioma.
   - La vuelta a `es` va antes de `localStorage.clear()`, de modo que el `ikrive.locale` que escribe `languageChanged` se borra.
   - La condición `i18n.language !== 'es'` evita un `changeLanguage` en cada test.
   - En Sonner 2.0.8, `dismiss()` sin id marca como descartados los toasts activos, y un `Toaster` nuevo ya no los vuelve a mostrar (lo confirma la mutación 2).

## Tasks

- No aplica (`"sdd": false`, sin `tasks.md`). El plan de `progress/current.md` (4 pasos) está cumplido.

## Checkpoints

- C1: [x] `pnpm harness` en verde. Hay una sola feature activa (#105, `in_progress`) y la rama es `feat/web-tests-order-independent`.
- C2: [x] No aplica (`"sdd": false`). La trazabilidad acceptance ↔ evidencia está arriba.
- C3: [x] Solo hay cambios en los tests de `apps/web`, en el setup y helper de test, en `feature_list.json` (`pending` → `in_progress`) y en `progress/`. No hay código de producción, cambios de otras features ni refactors no pedidos.
- C4: [x] No aplica a la arquitectura de API ni a la UI. La infraestructura de test va en `apps/web/src/test/`, como el resto de helpers.
- C5: [x] Sin `any`, `@ts-ignore`, `console.log` ni código comentado nuevos. Los comentarios explican el porqué.
- C6: [x] `pnpm harness --full` en verde (según el leader) y 2 pasadas aleatorias en verde (las mías). Los tests nuevos afirman resultados concretos y las mutaciones demuestran que distinguen un setup bueno de uno roto. Sin capturas, porque no hay cambios de UI.
- C7: [x] `progress/impl_web-tests-order-independent.md` incluye los archivos tocados, las causas, las semillas y la salida del harness. `progress/current.md` describe la sesión. `docs/PLAN.md` no hace falta tocarlo: no cierra fase.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

- Un test de `settings-page.test.tsx` lleva un comentario de que los toasts de tests anteriores aún pueden verse, y él y otro test de guardado conservan un rodeo para eso. Ahora sobra porque el setup descarta los toasts. Tampoco se han quitado los `toast.dismiss()` redundantes de 28 ficheros. Es inocuo, pero se podría limpiar en otra feature.
- La sugerencia del implementer sigue en pie: documentar `trackImports` en `CONTRIBUTING.md` › Tests para los futuros tests de «la web no carga el módulo nativo».
- `trackImports` resuelve `path` desde `src/test/module-imports.ts`, así que necesita el alias `@/`. Así lo dice su JSDoc, y en `download.test.ts` se usa bien (`'@/lib/native-files'` junto a `vi.mock('./native-files')`).

## Cambios requeridos

Ninguno.
