# Implementación: plug-in-hybrid-web (#128)

T1–T15 completadas. Sin cambios en `packages/`, `apps/api`, la base de datos ni el contrato HTTP.

## Archivos

Desde `apps/web/src/`, salvo que se indique otra ruta.

| Archivo | Cambio |
|---|---|
| `i18n/locales/{es,en}.json` | Textos de `design.md`, literales |
| `features/fuel/fuel.ts` | `hasEnergyChoice` (el vehículo admite más de una energía) y `chargeContext` (contexto `charge` de i18next) |
| `features/fuel/use-fuel-format.ts` | Recibe la `energy` |
| `features/fuel/form.ts` | `energy` opcional en el esquema; `defaultsFrom` recibe `fuelType` |
| `features/fuel/fuel-log-form.tsx` | Elección de energía, unidad y textos de carga |
| `features/fuel/fuel-logs-section.tsx` | Unidad por fila, energía en los detalles y textos de carga |
| `features/vehicles/vehicle-form.tsx` | Error de `fuelType` en su campo, con foco; rejilla alineada arriba (ver Desviaciones) |
| `features/stats/use-stats-format.ts` | Recibe la `energy` |
| `features/stats/vehicle-stats-section.tsx` | Tarjetas y desgloses de un PHEV |
| `features/stats/stats-charts.tsx` | `ConsumptionChart`, uno por energía, y nombre de la serie mensual |
| `e2e/tests/fuel-stats.spec.ts`, `CHANGELOG.md` | E2E de un PHEV y entradas en `[Unreleased]` |
| Tests | Los de la tabla siguiente. En los que ya existían solo cambian importaciones y las llamadas a `defaultsFrom`; ninguna aserción |

## Trazabilidad

Archivos de test: **F** `features/fuel/form.test.ts` · **D** `features/fuel/fuel-log-form.test.tsx` · **L** `features/fuel/fuel-logs-section.test.tsx` · **V** `features/vehicles/vehicle-save-errors.test.tsx` · **S** `features/stats/vehicle-stats-section.test.tsx` · **M** `features/mobile/local-mode.test.tsx` · **I** `i18n/locales.test.ts` · **E2E** `e2e/tests/fuel-stats.spec.ts` › `adds fuel and charges to a plug-in hybrid and shows both consumptions`

| R | Test |
|---|---|
| R1 | D › `asks for fuel or charge and proposes fuel`, `opens a charge with its energy and texts`; E2E |
| R2 | D › `does not ask for the energy of other vehicles`; F › `leaves the energy out for other fuel types` |
| R3 | F › `proposes fuel for a new log of a plug-in hybrid`; D › `asks for fuel or charge and proposes fuel` |
| R4 | F › `takes the stored energy when editing`; D › `opens a charge with its energy and texts` |
| R5 | D › `labels the values with the unit of the chosen energy`; E2E |
| R6 | D › `keeps the typed values when the energy changes` |
| R7 | D › `creates a charge`, `sends the fuel energy when it is not changed`, `turns a fuel log into a charge when editing`; E2E |
| R8 | D › `labels the values with the unit of the chosen energy`, `opens a charge with its energy and texts` |
| R9 | L › `shows each log of a plug-in hybrid in the unit of its energy`; E2E |
| R10 | L › `shows each log of a plug-in hybrid in the unit of its energy`, `does not name the energy in other vehicles` |
| R11 | L › `names a charge in its badge, actions and delete dialog`; D › `creates a charge`, `turns a fuel log into a charge when editing` |
| R12 | V › `explains on the field why a plug-in hybrid cannot change its fuel type` (gasolina y eléctrico), `keeps the generic error for other failures when editing` |
| R13 | S › `shows both average consumptions in their units` (métrico e imperial); E2E |
| R14 | S › `explains what is missing for one energy and keeps the other` (cada energía) |
| R15 | S › `shows both average consumptions in their units` |
| R16 | S › `draws a consumption chart per energy` |
| R17 | S › `explains what is missing for one energy and keeps the other` |
| R18 | S › `splits the cost per distance and the total cost into fuel and charges`, `explains what is missing for the cost per distance` |
| R19 | S › `splits the cost per distance and the total cost into fuel and charges` |
| R20 | S › `names the monthly series as fuel and charges` |
| R21 | S › `shows a single consumption without a breakdown` y los tests anteriores del archivo |
| R22 | M › `vehicle page adds a charge to a plug-in hybrid on the device` |
| R23 | I › `has the plug-in hybrid texts in both languages`, `es and en define the same keys` |

## Verificación

- `VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`: una ejecución, código 0, «Arnés en verde». Tests por paquete: 6, 420, 3, 1032 y 1311 (web), todos en verde.
- `pnpm build` y `pnpm --filter @ikrive/e2e test:e2e tests/fuel-stats.spec.ts --workers=1`: 3 de 3 (el `setup` y los dos tests del archivo). Se ejecutaron antes del ajuste de la rejilla de `vehicle-form.tsx`, que solo añade la clase `items-start`; no se han repetido.
- Durante el desarrollo, solo los archivos afectados, con `--maxWorkers=4`.

## Capturas

En `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/`. Cada una en `-light`, `-dark`, `-mobile` y `-mobile-dark` (`.png`):

- formulario con «Combustible»: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/form-fuel-{light,dark,mobile,mobile-dark}.png`
- formulario con «Carga eléctrica»: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/form-charge-{light,dark,mobile,mobile-dark}.png`
- lista: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/list-{light,dark,mobile,mobile-dark}.png`
- estadísticas con datos: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/stats-{light,dark,mobile,mobile-dark}.png`
- estadísticas sin datos suficientes: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/stats-empty-{light,dark,mobile,mobile-dark}.png`
- error de `fuelType`: `/tmp/claude-1000/s/215616212467/scratchpad/phev-web-xWNupN/shots/fueltype-error-{light,dark,mobile,mobile-dark}.png`

Se generaron las 24 y se miraron 11: estadísticas (claro, oscuro, móvil y sin datos), formulario (claro, oscuro y móvil), lista (oscuro y móvil) y error (claro, antes y después del ajuste, y móvil oscuro). Sin desbordamiento horizontal en la página del vehículo. La franja con la cabecera en `stats-mobile` y `list-mobile` es de la captura: la cabecera es fija y el elemento es más alto que la pantalla.

## Desviaciones

- **`vehicle-form.tsx`:** el mensaje largo de `fuelType` estiraba el campo «Tipo» vecino en escritorio. Se añadió `items-start` a la rejilla de «Identificación»; el diseño no lo mencionaba.
- **T13:** en lugar de `pnpm dev`, se arrancaron por separado la API (`tsx src/server.ts`) y Vite, sin leer el `.env`, con una base de datos temporal y en los puertos 3000 y 5273. Ambos se cerraron por su PID.
- **T10:** un test más de los pedidos, `explains what is missing for the cost per distance`.

## Sin probar

- La app en un teléfono Android: el modo local solo se ha probado en jsdom con SQLite en memoria.
- Safari y Firefox: capturas y E2E solo en Chromium.
- La interfaz en inglés solo tiene el test de claves; no se ha mirado en pantalla.
- El cambio de tipo rechazado en modo local desde el formulario: el test de R12 usa la API simulada. El modo local rechaza con el mismo `ApiError`.
