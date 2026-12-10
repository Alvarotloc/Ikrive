# Review — #111 vehicle-history-paginated

**Veredicto:** APPROVED

Rama `feat/vehicle-history-paginated`. **Segunda revisión (tras Gate 2)**: arreglo del salto de scroll en «Última»/«Primera» detectado en móvil real (ver más abajo). Diff revisado: `git diff main...HEAD` (spec y `feature_list.json`), `git diff` y los ficheros sin trackear (`lib/pagination.ts`, `lib/use-page.ts`, `components/pager.tsx` y sus tests, `features/vehicles/vehicle-page-history.test.tsx`).

## Trazabilidad requirements ↔ tests

- R1: [x] `apps/web/src/features/fuel/fuel-logs-section.test.tsx` › `paints only the newest 20 of 3000 refuels` (20 filas, 20 botones de editar, fechas de las 20 más recientes en orden, «1–20 de 3000»); `maintenance-timeline.test.tsx` › `paints 20 records per page grouped by year` y `expenses-section.test.tsx` › `paints 20 expenses per page in order` (títulos 1–20); `vehicle-page-history.test.tsx` › `opens the vehicle page with 3000 refuels painting 20 and the same totals` (ruta real, 20 `listitem`, primero el más reciente).
- R2: [x] `fuel-logs-section.test.tsx` › `next and previous pages show the following refuels in order` (Siguiente, Siguiente, Anterior: fechas exactas y siguen siendo 20 filas, no se acumulan), `last page shows the oldest refuels`; `expenses-section.test.tsx` › `paints 20 expenses per page in order` (Siguiente, Última, Primera con títulos exactos); `pager.test.tsx` › `asks for the page of each button` (páginas 1, 2, 4, 5 desde la 3).
- R3: [x] `pager.test.tsx` › `is a labelled navigation with a live range` («21–40 de 3000»); `fuel-logs-section.test.tsx` › `paints only the newest 20 of 3000 refuels` (paginador bajo la lista con «1–20 de 3000»).
- R4: [x] `pager.test.tsx` › `renders nothing with a single page` (20 elementos: ni `navigation` ni botones); `maintenance-timeline.test.tsx` › `changing the category goes back to the first page` (20 neumáticos → sin paginador).
- R5: [x] `pager.test.tsx` › `disables first and previous on the first page`.
- R6: [x] `pager.test.tsx` › `disables next and last on the last page`; `fuel-logs-section.test.tsx` › `last page shows the oldest refuels` (Siguiente desactivado).
- R7: [x] `pager.test.tsx` › `is a labelled navigation with a live range` (`getByRole('navigation', { name })` y `aria-live="polite"` en el elemento del rango). Los tests de sección localizan cada `nav` por su nombre propio («Páginas de repostajes/mantenimientos/gastos»).
- R8: [x] `maintenance-timeline.test.tsx` y `expenses-section.test.tsx` › `changing the category goes back to the first page` (página 2 → chip → «1–20 de 25» y títulos 1–20; al volver a «Todas», página 1); `use-page.test.tsx` › `goes back to the first page when the reset key changes`.
- R9: [x] `fuel-logs-section.test.tsx` › `falls back to the previous page when its last refuel is deleted` (41 → página 3 → borrado real vía `DELETE` + refetch → «21–40 de 40», 20 filas y «Anterior» lleva a la 1); `use-page.test.tsx` › `stays on the last page that exists when the list shrinks`; `pagination.test.ts` › `clamps a page past the end to the last page`.
- R10: [x] `maintenance-timeline.test.tsx` › `paints 20 records per page grouped by year` (página 1: solo «2025»; página 2: «2025» con 5 y «2024» con 15; última: solo «2024»).
- R11: [x] `pagination.test.ts` › `concatenating every page gives the original list` (3000 elementos, 150 páginas) y `slices the requested page in order`; tests de sección con orden exacto de fechas/títulos (mantenimiento recibe los registros desordenados a propósito).
- R12: [x] `vehicle-page-history.test.tsx` › `opens the vehicle page with 3000 refuels painting 20 and the same totals` (totales del mock deliberadamente distintos de la suma de filas aparecen tal cual en «Coste total» y «Gasto en mantenimiento»).
- R13: [x] `fuel-logs-section.test.tsx` › `paints the newest 20 refuels of the local database` (`createLocalDataSource` sobre `createMemorySqlite`, 3000 filas reales, `mockApi({})` impide red; 20 filas, rango y orden).
- R14: [x] Claves `pager.*` y `*.pagesLabel` en `es.json` y `en.json`; `apps/web/src/i18n/locales.test.ts` (paridad de claves) en verde.
- R15: [x] `pnpm harness --full` ejecutado de nuevo por el reviewer tras el arreglo: verde (web 135 ficheros / 1053 tests, api 872, db 3, resto OK; lint y typecheck OK).
- R16: [x] `pager.test.tsx` › `moves focus to previous when last disables itself`, `moves focus to next when first disables itself` (afirman `toHaveFocus`), `keeps the focus on the pressed button while it stays enabled` y, tras el arreglo, `moves the focus without scrolling to the pager` (`apps/web/src/components/pager.test.tsx:103`: espía `HTMLElement.prototype.focus`, filtra por `mock.contexts` las llamadas sobre «Anterior»/«Siguiente» y exige exactamente `[[{ preventScroll: true }], [{ preventScroll: true }]]`; con el `focus()` anterior las llamadas serían `[[], []]` y falla).
- R17: [x] `fuel-logs-section.test.tsx` › `changing page scrolls to the top of the refuels` (no se llama en el render inicial; una llamada con `{ block: 'start', behavior: 'smooth' }` sobre el elemento que contiene el heading «Repostajes»); `pager.test.tsx` › `scrolls the history back to its start only after a button press` (`behavior: 'auto'` con reduced motion).

## Tasks

- T1–T14 y T8b: [x]

## Checkpoints

- C1: [x] `pnpm harness` verde; una sola feature activa; rama `feat/vehicle-history-paginated`.
- C2: [x] Spec completo, EARS, tabla de acceptance completa; tasks `[x]`; cada R con test abierto y leído.
- C3: [x] El diff solo toca lo previsto en el design (`lib/pagination.ts`, `lib/use-page.ts`, `components/pager.tsx`, tres secciones, i18n, CHANGELOG, tests). Sin cambios en `packages/`, `apps/api`, `DataSource` ni BD. Desviaciones menores documentadas en `impl_` (prop `scrollTarget`, `scroll-mt-16`), dentro de lo que T8b dejaba abierto.
- C4: [x] Sin API ni BD. Web: secciones en `features/<dominio>/`, datos con las `queryOptions` existentes, textos en ambos idiomas, `Button` de la UI reutilizado. Lógica pura (`paginate`) es de vista y vive en `apps/web/src/lib` con test unitario, como decide el design.
- C5: [x] Sin `any`, `@ts-ignore`, `console.log` ni TODOs. Fechas de test `YYYY-MM-DD` con `addDays`.
- C6: [x] Harness verde; tests afirman resultados concretos; el test local usa SQLite en memoria real. Capturas claro/oscuro/móvil en `/tmp/claude-1000/s/210729207619/scratchpad/visual-QtSoss/shots/` (revisada `mobile-fuel-last-viewport.png`: rango y botones desactivados correctos).
- C7: [x] `impl_` con archivos, mapa R→test y salida; `current.md` al día; PLAN no cambia (no cierra fase).

## Segunda revisión: arreglo del salto de scroll

- Cambiado desde la primera aprobación solo `apps/web/src/components/pager.tsx` y `apps/web/src/components/pager.test.tsx` (por fecha de modificación; el resto del diff de código es idéntico al ya revisado). `feature_list.json` añade además #129 `stats-charts-long-history` como `pending` (backlog, no código).
- `pager.tsx:43-48`: los dos `focus()` del efecto pasan a `focus({ preventScroll: true })`, con comentario del porqué. Correcto: el foco sigue yendo al botón contrario (R16) y el único desplazamiento es el `scrollIntoView` de `scrollTarget` (R17), que sigue después. Cubre las cuatro rutas (Primera/Anterior → página 1; Siguiente/Última → última página).
- El test nuevo afirma el argumento concreto y además `toHaveFocus`, así que no se puede cumplir quitando el foco. Los clics de `user-event` enfocan el botón pulsado («Última», «Primera»), que el filtro por contexto excluye, por lo que la igualdad exacta es estable.
- Nada más roto: harness completo en verde, #111 sigue siendo la única feature `in_progress`.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

- Las capturas están en el scratchpad de la sesión (`/tmp/...`), no versionadas: se pierden al limpiar `/tmp`. No hay captura de la sección de gastos (mismo `Pager`).
- No se ha medido el tiempo de apertura en un móvil real (riesgo «Lectura en local con 3000 filas» del design); la lista completa sigue cruzando el puente de SQLite.
- El scroll (R17) solo tiene test de sección en repostajes; mantenimientos y gastos comparten el mismo `Pager` con `scrollTarget`, cubierto por `pager.test.tsx`.
- `Pager` usa un `useEffect` sin dependencias que corre en cada render; sale enseguida si no hay botón pulsado. Coste despreciable.
- El arreglo no tiene prueba automatizada de scroll real (jsdom no desplaza); conviene repetir en el móvil la pulsación de «Última»/«Primera» antes del merge.
- `feature_list.json` incluye en esta rama el alta de #129 `stats-charts-long-history`: es contabilidad del harness, pero entra en el merge de #111.
- `format.number` en español no agrupa 4 cifras («3000»), en inglés sí («3,000»): coherente con el resto de la app.

## Cambios requeridos

Ninguno.
