# Implementación: vehicle-history-paginated (#111)

Rama `feat/vehicle-history-paginated`. Tasks T1–T14 y T8b marcadas en `specs/vehicle-history-paginated/tasks.md`. Sin commits.

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `apps/web/src/lib/pagination.ts` (nuevo) | `HISTORY_PAGE_SIZE = 20`, `Page<T>` y `paginate(items, page, size)`. No reordena; acota `page` a `[1, pageCount]`; una lista vacía da una página vacía (`from: 0`). |
| `apps/web/src/lib/use-page.ts` (nuevo) | `usePage(items, resetKey?)`: la página pedida va en `useState`. Vuelve a la 1 cuando cambia `resetKey`, ajustando el estado durante el render como hace el filtro de las secciones. Si `paginate` acota la página, sincroniza el estado con la página efectiva. |
| `apps/web/src/components/pager.tsx` (nuevo) | `Pager`: `<nav aria-label>` con «Primera», «Anterior», «Siguiente» y «Última» (`Button ghost sm`, de 36 px de alto, solo iconos en móvil y con texto desde `sm`; el `aria-label` coincide con el texto) y el rango en un `<p aria-live="polite">` con números de `useFormat`. Devuelve `null` si solo hay una página. Tras pulsar un botón (y solo entonces, gracias a la ref `pressed`) hace dos cosas. Si el botón pulsado queda desactivado, lleva el foco a «Anterior» o «Siguiente» (R16). Además desplaza `scrollTarget` a la vista con `scrollIntoView({ block: 'start' })`, con `behavior: 'auto'` si se ha pedido menos movimiento (`prefers-reduced-motion`) y `'smooth'` si no (R17). |
| `apps/web/src/features/fuel/fuel-logs-section.tsx` | `useMemo(sortFuelLogs)` → `usePage`, `.map` sobre `page.items` y `Pager` bajo la lista. Ref en `CardHeader` como destino del scroll. |
| `apps/web/src/features/maintenance/maintenance-timeline.tsx` | `useMemo(sortRecords(filterRecords(…)))` → `usePage(sorted, filter)` → `groupByYear(page.items)` y `Pager`. `availableCategories` y `useRestoredCapture` siguen trabajando sobre `records` completos. |
| `apps/web/src/features/expenses/expenses-section.tsx` | `useMemo(sortExpenses(filterExpenses(…)))` → `usePage(sorted, filter)` y `Pager`. |
| `apps/web/src/i18n/locales/{es,en}.json` | `pager.first/previous/next/last/range` y `fuel/maintenance/expenses.pagesLabel`. |
| `CHANGELOG.md` | `[Unreleased]` › `Changed`: los historiales se muestran de 20 en 20. |
| Tests | `lib/pagination.test.ts`, `lib/use-page.test.tsx`, `components/pager.test.tsx` y `features/vehicles/vehicle-page-history.test.tsx` son nuevos. A `fuel-logs-section.test.tsx`, `maintenance-timeline.test.tsx` y `expenses-section.test.tsx` se les ha añadido un bloque `describe(… pages)` al final; los tests que ya había no se han tocado. |

Sin cambios en `packages/`, `apps/api`, `DataSource`, `http.ts`, `local/` ni en la base de datos.

## Trazabilidad

| R | Archivo › test |
|---|---|
| R1 | `fuel-logs-section.test.tsx` › `paints only the newest 20 of 3000 refuels`; `maintenance-timeline.test.tsx` › `paints 20 records per page grouped by year`; `expenses-section.test.tsx` › `paints 20 expenses per page in order`; `vehicle-page-history.test.tsx` › `opens the vehicle page with 3000 refuels painting 20 and the same totals`; `pagination.test.ts` › `pages of 20 by default` |
| R2 | `fuel-logs-section.test.tsx` › `next and previous pages show the following refuels in order`, `last page shows the oldest refuels`; `pager.test.tsx` › `asks for the page of each button`; `expenses-section.test.tsx` › `paints 20 expenses per page in order` |
| R3 | `pager.test.tsx` › `is a labelled navigation with a live range`; `fuel-logs-section.test.tsx` › `paints only the newest 20 of 3000 refuels` |
| R4 | `pager.test.tsx` › `renders nothing with a single page`; `maintenance-timeline.test.tsx` › `changing the category goes back to the first page` (20 neumáticos, sin paginador); los tests de sección que ya había (menos de 20 registros) pasan sin cambios |
| R5 | `pager.test.tsx` › `disables first and previous on the first page` |
| R6 | `pager.test.tsx` › `disables next and last on the last page`; `fuel-logs-section.test.tsx` › `last page shows the oldest refuels` |
| R7 | `pager.test.tsx` › `is a labelled navigation with a live range` |
| R8 | `maintenance-timeline.test.tsx` › `changing the category goes back to the first page`; `expenses-section.test.tsx` › `changing the category goes back to the first page`; `use-page.test.tsx` › `goes back to the first page when the reset key changes` |
| R9 | `fuel-logs-section.test.tsx` › `falls back to the previous page when its last refuel is deleted`; `pagination.test.ts` › `clamps a page past the end to the last page`; `use-page.test.tsx` › `stays on the last page that exists when the list shrinks` |
| R10 | `maintenance-timeline.test.tsx` › `paints 20 records per page grouped by year` |
| R11 | `pagination.test.ts` › `slices the requested page in order`, `concatenating every page gives the original list`; `fuel-logs-section.test.tsx` › `next and previous pages show the following refuels in order`; `expenses-section.test.tsx` › `paints 20 expenses per page in order` |
| R12 | `vehicle-page-history.test.tsx` › `opens the vehicle page with 3000 refuels painting 20 and the same totals` (totales del mock que no salen de las filas: 3000 × 58,36 € serían 175.080 €) |
| R13 | `fuel-logs-section.test.tsx` › `paints the newest 20 refuels of the local database` (`createLocalDataSource` sobre `createMemorySqlite`, 3000 filas insertadas en lotes de 500 con Drizzle) |
| R14 | Claves en `es.json` y `en.json` (el test de claves i18n del harness pasa) |
| R15 | `pnpm harness --full` (abajo) |
| R16 | `pager.test.tsx` › `moves focus to previous when last disables itself`, `moves focus to next when first disables itself`, `keeps the focus on the pressed button while it stays enabled`, `moves the focus without scrolling to the pager` (`focus` con `{ preventScroll: true }`, para no chocar con R17) |
| R17 | `fuel-logs-section.test.tsx` › `changing page scrolls to the top of the refuels` (no se llama en el render inicial); `pager.test.tsx` › `scrolls the history back to its start only after a button press` (con menos movimiento → `behavior: 'auto'`) |

## `pnpm harness --full`

```
e2e test:            Test Files  2 passed (2)     Tests  6 passed (6)
packages/shared test: Test Files 45 passed (45)   Tests  367 passed (367)
packages/db test:    Test Files  1 passed (1)     Tests  3 passed (3)
apps/api test:       Test Files 57 passed (57)    Tests  872 passed (872)
apps/web test:       Test Files 135 passed (135)  Tests  1053 passed (1053)
[OK]    pnpm test
[OK]    Arnés en verde.
```

Lint (Biome) y typecheck, en verde. Ningún test nuevo pasa de 0,55 s; el local con 3000 filas tarda unos 0,4 s.

## Revisión visual

Lancé la API con `tsx src/server.ts` y la web con `vite`, el equivalente a `pnpm dev`, sobre un `DATA_DIR` temporal y sin el `.env`. Sembré los datos por la API: 45 repostajes, 30 mantenimientos y 25 gastos. Saqué las capturas con Playwright y `/usr/bin/google-chrome`. Paré los dos procesos por PID al terminar. Capturas en `/tmp/claude-1000/s/210729207619/scratchpad/visual-QtSoss/shots/`:

- Claro: `light-fuel-p1.png`, `light-fuel-last-viewport.png`, `light-maintenance-p1.png`
- Oscuro: `dark-fuel-p1.png`, `dark-fuel-last-viewport.png`, `dark-maintenance-p1.png`
- Móvil (390×844): `mobile-fuel-p1.png`, `mobile-fuel-last-viewport.png`, `mobile-maintenance-p1.png` y sus `mobile-dark-*`

Tras pulsar «Última», el foco acaba en «Anterior» en los cuatro casos. La vista se desplaza al encabezado de la sección y, en móvil, la cabecera fija no lo tapa.

No había un móvil disponible, así que no he medido el tiempo de apertura en el dispositivo (riesgo «Lectura en local con 3000 filas» del design).

## Cambio tras Gate 2: salto de scroll al mover el foco

En el móvil real (ver bitácora de `progress/current.md`), al pulsar «Última» o «Primera» el `focus()` al botón contrario no llevaba `preventScroll`: el navegador saltaba ~2000 px hasta el paginador y luego el `scrollIntoView` suave volvía al encabezado, una ida y vuelta de ~1 s.

- `apps/web/src/components/pager.tsx`: los dos `focus()` del efecto pasan a `focus({ preventScroll: true })`, con un comentario del porqué. El único desplazamiento tras pulsar es el de `scrollTarget` (R17); el foco sigue yendo al botón contrario (R16).
- `apps/web/src/components/pager.test.tsx`: test nuevo `moves the focus without scrolling to the pager`. Espía `HTMLElement.prototype.focus`, pulsa «Última» y luego «Primera», y comprueba que las llamadas sobre «Anterior» y «Siguiente» llevan `{ preventScroll: true }`. Comprobado que falla con el `focus()` anterior (1 failed | 9 passed) y pasa con el arreglo.
- `pnpm harness --full` en verde de nuevo (apps/web: 135 archivos, 1053 tests).

## Desviaciones del spec

- **Destino del scroll (T8b):** el design dejaba elegir dónde ponerlo («p. ej. … en el `Pager` que reciba la ref del encabezado»). Va en el `Pager`, con una prop opcional `scrollTarget` añadida a la firma del design. Lo apunta una ref en el `CardHeader` de cada sección. Así el foco (R16) y el scroll (R17) salen del mismo «botón pulsado» y no se disparan en el render inicial ni con R8/R9.
- **`scroll-mt-16 md:scroll-mt-0` en el `CardHeader`** de las tres secciones, para que la cabecera fija del móvil no tape el encabezado al desplazarse. Es una clase de Tailwind sin colores nuevos.
- **Tests extra, fuera de la lista de tasks:** `use-page.test.tsx`, que da su test propio al hook de T3; y en `pager.test.tsx`, `keeps the focus on the pressed button while it stays enabled` y `scrolls the history back to its start only after a button press`.
- **Stubs en los tests:** jsdom no implementa `scrollIntoView` ni `matchMedia`. Los bloques nuevos de los tests de sección definen `HTMLElement.prototype.scrollIntoView` en `beforeEach`, lo quitan en `afterEach` y usan `mockMediaQuery`. `src/test/setup.ts` no se ha tocado.
