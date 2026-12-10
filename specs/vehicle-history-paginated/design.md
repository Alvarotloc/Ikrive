# Design — vehicle-history-paginated

## Decisiones a validar en Gate 1

1. **Paginación solo en la vista, no en la capa de datos.** `DataSource.fuelLogs/maintenance/expenses.list` siguen devolviendo la lista completa, en HTTP y en local; lo que se acota es lo que se pinta. No cambia ni la API, ni `http.ts`, ni `local/`, ni `packages/`. Motivo en «Alternativas descartadas».
2. **Páginas, no «Mostrar más».** Un «Mostrar más» acumulativo acabaría con las 3000 filas en el DOM para llegar al repostaje más antiguo, que es justo lo que el acceptance pide evitar; con páginas el DOM nunca pasa de 20 filas por historial.
3. **Tamaño de página: 20**, el mismo en los tres historiales (`HISTORY_PAGE_SIZE`). Controles: «Primera», «Anterior», «Siguiente», «Última» y el rango «21–40 de 3000». Sin selector de tamaño ni salto a una página concreta.
4. **Documentos fuera.** Hay como mucho unos pocos por vehículo (uno por póliza, ITV…), el import CSV no los crea y su sección no crece como las otras. El historial de km de la ficha ya está acotado a 8 lecturas (`OdometerTimeline`, `VISIBLE_READINGS`) y no se toca.
5. **La página no se guarda** en la URL ni entre visitas: al volver a la ficha se empieza en la página 1. Tras crear un registro el historial se queda en la página en la que estaba (si es la 1, el nuevo aparece arriba).
6. **Foco y scroll al cambiar de página (añadido en Gate 1).** Si el botón pulsado queda `disabled` en la página nueva («Última» → última página, «Primera» → primera), el `Pager` mueve el foco al botón activo del lado contrario («Anterior» o «Siguiente») para no perderlo en el `body` (R16). Al cambiar de página, la sección desplaza la vista al principio de su historial (`scrollIntoView({ block: 'start' })` sobre el encabezado de la sección, con `behavior: 'auto'` si `prefers-reduced-motion`) (R17). No se desplaza en el render inicial ni cuando la página cambia por R8/R9.

## Estado actual

- La ruta `routes/_app/vehicles/$vehicleId/index.tsx` precarga en el loader todas las listas (`fuelLogsQuery`, `maintenanceQuery`, `expensesQuery`, …) y cada sección hace `.map` sobre la lista entera: `FuelLogsSection` → `sortFuelLogs(logs).map`, `MaintenanceSection` → `groupByYear(filterRecords(…))`, `ExpensesSection` → `sortExpenses(filterExpenses(…)).map`.
- Cada fila monta botones, un `AlertDialog` cerrado y un `useMutation` propio: con 3000 repostajes son 3000 de cada, y es lo que hace que la ficha tarde ~4 s en el móvil y que TalkBack no llegue a leerla.
- Los totales de la ficha no salen de las filas: `MaintenanceSpendingMetric` usa `maintenance.spending` y `VehicleStatsSection` usa `stats`, que calculan la API y `local/stats.ts` sobre toda la base. Paginar la vista no los toca.
- `MaintenanceSection` usa la lista completa para `availableCategories` y para la restauración de la cámara (`useRestoredCapture` busca el `recordId` en `records`). Las dos cosas siguen funcionando porque la lista completa sigue en memoria.

## Archivos por capa

### `packages/shared`, `packages/db`, `apps/api`, `apps/web/src/lib/data-source/`

Sin cambios. Sin migración. Los dos backends (HTTP y local) siguen sirviendo la lista completa: la paginación vive en los componentes, que son los mismos en los dos modos, así que R13 se cumple por construcción y se comprueba con un test sobre el `DataSource` local (T9).

### `apps/web/src/lib/pagination.ts` (nuevo, lógica pura)

```ts
export const HISTORY_PAGE_SIZE = 20;

export interface Page<T> {
  items: T[];      // registros de la página, en el orden recibido
  page: number;    // página efectiva (1-based), ya acotada a [1, pageCount]
  pageCount: number; // ≥ 1 (una lista vacía tiene una página vacía)
  from: number;    // posición 1-based del primero (0 si vacía)
  to: number;      // posición 1-based del último
  total: number;
}

export function paginate<T>(items: readonly T[], page: number, size = HISTORY_PAGE_SIZE): Page<T>;
```

`paginate` no ordena: recibe la lista ya ordenada y filtrada. Acotar `page` aquí es lo que cubre R9.

### `apps/web/src/lib/use-page.ts` (nuevo)

```ts
/** Página actual de un historial: vuelve a la 1 cuando cambia `resetKey` (p. ej. el filtro). */
export function usePage<T>(items: readonly T[], resetKey?: unknown): Page<T> & { setPage(page: number): void };
```

Guarda la página pedida en `useState`; si `resetKey` cambia, la pone a 1 (mismo patrón «ajustar estado durante el render» que ya usa `MaintenanceSection` para el filtro); si `paginate` la acota, sincroniza el estado con la página efectiva para que «Anterior» parta de ella.

### `apps/web/src/components/pager.tsx` (nuevo)

```tsx
export function Pager(props: {
  label: string;               // nombre accesible del nav, p. ej. «Páginas de repostajes»
  page: number; pageCount: number; from: number; to: number; total: number;
  onPageChange(page: number): void;
}): JSX.Element | null;        // null si pageCount ≤ 1 (R4)
```

`<nav aria-label={label}>` con cuatro `Button variant="ghost" size="sm"` (iconos `ChevronsLeft`, `ChevronLeft`, `ChevronRight`, `ChevronsRight` con `aria-label` y texto visible desde `sm`), `disabled` en los extremos (R5, R6) y `<p aria-live="polite">` con `t('pager.range', { from, to, total })` (R3, R7). Números con `useFormat` para los separadores de miles. Mínimo 36 px de alto por botón (táctil), en una fila que se envuelve en móvil.

### `apps/web/src/features/`

- `fuel/fuel-logs-section.tsx`: `const page = usePage(sortFuelLogs(logs))` (con `useMemo` sobre `logs`), `.map` sobre `page.items`, `<Pager label={t('fuel.pagesLabel')} …>` bajo el `<ol>`.
- `maintenance/maintenance-timeline.tsx`: ordena y filtra (`sortRecords(filterRecords(records, filter))`), `usePage(sorted, filter)` y agrupa con `groupByYear(page.items)` (R10). `availableCategories` y `useRestoredCapture` siguen sobre `records`.
- `expenses/expenses-section.tsx`: `usePage(sortExpenses(filterExpenses(expenses, filter)), filter)`.
- `groupByYear` ya ordena con `sortRecords`; al recibir una página ya ordenada el resultado no cambia (orden estable). No se toca.

### i18n (`apps/web/src/i18n/locales/{es,en}.json`)

- `pager.first|previous|next|last`: «Primera», «Anterior», «Siguiente», «Última» / «First», «Previous», «Next», «Last».
- `pager.range`: «{{from}}–{{to}} de {{total}}» / «{{from}}–{{to}} of {{total}}».
- `fuel.pagesLabel`, `maintenance.pagesLabel`, `expenses.pagesLabel`: «Páginas de repostajes» / «Refuel pages», etc.

### `CHANGELOG.md`

`[Unreleased]` › `Changed`: la ficha del vehículo muestra los repostajes, mantenimientos y gastos de 20 en 20 y abre rápido con historiales largos.

## Contrato HTTP

Sin cambios.

## Impacto en UI

- Estados vacío / carga / error: los de siempre (el paginador no aparece con 0–20 registros).
- Móvil: el paginador ocupa una fila bajo la lista; en pantallas estrechas solo iconos con `aria-label`, el rango debajo o al lado.
- Modo oscuro: solo usa `Button` y `text-muted-foreground`, sin colores nuevos.
- Accesibilidad: el DOM baja de miles de filas a ≤ 20 por historial; el rango se anuncia al cambiar de página; el foco se queda en el botón pulsado salvo que quede desactivado, en cuyo caso pasa al botón activo del lado contrario (decisión 6); al cambiar de página se desplaza al principio del historial.

## Alternativas descartadas

- **Paginar en la capa de datos (`limit`/`offset` o cursor en `GET /vehicles/:id/fuel-logs`, `maintenance`, `expenses` y en `local/`).** Cambia el contrato de `DataSource` en los dos backends, obliga a llevar al servidor los filtros de categoría y `availableCategories` (que hoy salen de la lista completa), rompe la búsqueda del `recordId` de la restauración de la cámara y complica las invalidaciones (`queryKeys.vehicles.*` por página). No se ha medido por separado, pero lo que crece con las filas es sobre todo el render (3000 filas con sus botones, diálogos y mutaciones), no un `SELECT` de 3000 filas pequeñas; si tras esta feature la lectura en el móvil sigue siendo lenta, se abre una feature aparte con medidas.
- **Virtualizar la lista (`@tanstack/react-virtual`).** Nueva dependencia, un scroll dentro de la página, y los lectores de pantalla solo ven las filas montadas sin poder llegar al resto con navegación lineal: empeora justo el problema de TalkBack.
- **«Mostrar más» acumulativo.** Ver decisión 2.

## Riesgos

- **Lectura en local con 3000 filas.** La lista completa sigue cruzando el puente de `@capacitor-community/sqlite`. Se acepta (ver alternativas); la verificación manual del implementer en el móvil, si está disponible, anota el tiempo de apertura en `progress/impl_vehicle-history-paginated.md`.
- **Tests existentes de las secciones** usan menos de 20 registros: siguen pasando sin cambios y sin paginador (R4).
- **Datos del test de 3000 repostajes.** Se generan en el propio test (bucle, sin fixtures en disco). En el test local se insertan con un `insert` por lotes de Drizzle, no con 3000 `fuelLogs.create`, para no rozar el timeout de 5 s. Nada de carga artificial ni repeticiones.

## Fuera de alcance

- Documentos, lecturas de km (ya acotadas a 8) y la página `/odometer`.
- Cambios en la API, `DataSource`, `packages/` o la base de datos.
- Búsqueda, salto a página o recordar la página entre visitas.
