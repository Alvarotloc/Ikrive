# Design — plug-in-hybrid-web

## Idea

La API y el modo local ya guardan `energy` y devuelven `byEnergy` (#127). Aquí solo cambia la interfaz: la unidad pasa a salir de la **energía de cada repostaje**, no del vehículo, y las estadísticas se desglosan cuando `byEnergy` no es `null`.

Sin cambios en `packages/`, `apps/api`, la base de datos ni el contrato HTTP. Se reutilizan de `@ikrive/shared` `fuelEnergiesOf`, `defaultFuelEnergy` y `fuelEnergyUnit`.

## Dónde aparecen repostajes, unidades o consumos

Rutas desde `apps/web/src/`.

| Sitio | Hoy | Cambio |
|---|---|---|
| `features/fuel/use-fuel-format.ts` | Unidad según `fuelType` | Recibe la `energy` |
| `features/fuel/{form.ts,fuel-log-form.tsx}` | Sin energía | Elección, unidad y textos |
| `features/fuel/fuel-logs-section.tsx` | Cargas en litros | Unidad por fila y textos de carga |
| `features/stats/{use-stats-format.ts,vehicle-stats-section.tsx,stats-charts.tsx}` | Un consumo | Dos en un PHEV |
| `features/vehicles/vehicle-form.tsx` | Error genérico | Error en el campo |
| `features/csv-import/` | Ya usa `csvImportTarget` y solo muestra recuentos | Ninguno |
| `features/vehicles/odometer-timeline.tsx` | Origen «Repostaje», sin cantidades | Ninguno: el origen de la lectura no guarda la energía, y un eléctrico ya se ve así |
| `routes/_app/vehicles/$vehicleId/index.tsx`, `features/vehicles/vehicle-card.tsx`, informe de venta (`packages/shared/src/domain/sale-report.ts`) | Como mucho, el tipo de combustible | Ninguno |
| `features/data-portability/data-section.tsx` | Recuento de repostajes | Ninguno |

## Formulario

`form.ts`:

- `fuelFormSchema` gana `energy: z.enum(FUEL_ENERGIES).optional()`.
- `defaultsFrom` recibe además `fuelType`. Si `fuelEnergiesOf(fuelType).length > 1`, `energy` es `log?.energy ?? defaultFuelEnergy(fuelType)`; si no, `undefined`, que no viaja en el JSON: el cuerpo de los demás vehículos no cambia.

`fuel-log-form.tsx`:

- Si `energy` está definida, un `<fieldset>` con `<legend>` y dos radios nativos (`accent-primary`, como las casillas actuales) es el **primer** bloque del formulario, en línea y con el área táctil completa en la etiqueta.
- La energía vigente es `form.watch('energy') ?? defaultFuelEnergy(vehicle.fuelType)` y alimenta `useFuelFormat`. Cambiarla no toca los demás campos ni el valor «Calculado».
- El título del diálogo no cambia: «Añadir repostaje» / «Editar repostaje».

**Edición:** la elección también aparece al editar. Es la forma de corregir desde la web los kWh que quedaron como litros en #127: se marca «Carga eléctrica» y se guarda, con la misma cantidad y los mismos precios.

## Lista

- `FuelLogRow` llama a `useFuelFormat(log.energy)`. En los demás vehículos la energía guardada siempre es la del tipo (invariante de #127), así que ven lo mismo que hoy.
- En un PHEV, la línea de detalles empieza por la energía: «Carga · 10 mar 2025 · 12.000 km · 0,18 €/kWh».
- Los textos de carga usan el `context: 'charge'` de i18next (precedente: `totalCostHint_noPurchase`), solo si el vehículo es un PHEV y la energía es `electricity`.

## Cambio de tipo de combustible

`vehicle-form.tsx`: si el error es un `ApiError` 400 con `errors` en la ruta `fuelType`, se hace `form.setError('fuelType', …, { shouldFocus: true })`, sin toast. El foco importa porque el botón queda al final y el campo al principio. Cualquier otro error sigue con el toast genérico.

El mensaje sale del tipo que se intentaba guardar, no del texto en inglés de la API: si admite `electricity`, estorban los repostajes de combustible; si no, las cargas. Local y servidor devuelven los mismos `errors`. No propone cambiar la energía de los repostajes bien apuntados: convertiría kWh en litros, o al revés, y falsearía el consumo.

## Estadísticas

`useStatsFormat(energy: FuelEnergy)` sustituye a `useStatsFormat(fuelType)`. La interfaz se decide con `stats.byEnergy`, no con `fuelType`: nunca se pide un desglose que no ha llegado.

| Tarjeta | Sin `byEnergy` | PHEV |
|---|---|---|
| Consumo | «Consumo medio» | «Consumo medio de combustible» y «Consumo eléctrico medio», de `byEnergy.*.consumption` |
| Energía por km | «Combustible por km» | «Combustible y cargas por km»: `costPerDistance.fuel`, con el desglose de `byEnergy.*.costPerDistance` debajo |
| Coste total | Desglose actual | El mismo, con `byEnergy.fuel.spending` y `byEnergy.electricity.spending` por separado |

`stats-charts.tsx`: el gráfico de consumo se extrae a un componente, que lleva sus propios hooks de ancho y densidad y sirve igual para una serie larga:

```ts
function ConsumptionChart(props: {
  title: string;
  emptyText: string;
  energy: FuelEnergy;
  segments: VehicleStats['series']['consumptionBySegment'];
}): ReactNode;
```

Sin `byEnergy` se pinta uno, con los textos actuales; en un PHEV, dos seguidos, en el mismo sitio. En escritorio quedan cinco gráficos en dos columnas, con un hueco al final. En «Gasto por mes» solo cambia el nombre de la serie.

Estados: vacío por energía (R14, R17); carga y error, los de la sección. Los colores son los tokens actuales, válidos en modo oscuro.

## i18n

| Clave | es | en |
|---|---|---|
| `fuel.fields.energy` | ¿Qué has repuesto? | What did you add? |
| `fuel.energyOptions.fuel` / `.electricity` | Combustible / Carga eléctrica | Fuel / Electric charge |
| `fuel.energies.fuel` / `.electricity` (lista) | Combustible / Carga | Fuel / Charge |
| `fuel.fields.fullTank_charge` | Batería cargada hasta el nivel habitual | Battery charged to its usual level |
| `fuel.fields.missedPrevious_charge` | Me salté una carga anterior | I missed a previous charge |
| `fuel.fullTank_charge` | Completa | Full |
| `fuel.{created,updated,deleted}_charge` | Carga añadida / actualizada / eliminada | Charge added / updated / deleted |
| `fuel.{editLabel,deleteLabel}_charge` | Editar / Eliminar la carga del {{date}} | Edit / Delete the charge of {{date}} |
| `fuel.deleteTitle_charge` | ¿Eliminar la carga del {{date}}? | Delete the charge of {{date}}? |
| `fuel.deleteDescription_charge` | Se borrarán la carga y su lectura de kilómetros. No se puede deshacer. | The charge and its odometer reading will be deleted. This cannot be undone. |
| `vehicles.form.fuelTypeHasCharges` | Hay cargas eléctricas guardadas y este tipo no las admite. Corrige las que estén mal apuntadas o elimina las que sobren, y vuelve a intentarlo. | There are saved electric charges and this type does not allow them. Correct the ones logged by mistake or delete the ones you do not need, and try again. |
| `vehicles.form.fuelTypeHasFuel` | Hay repostajes de combustible guardados y este tipo no los admite. Corrige los que estén mal apuntados o elimina los que sobren, y vuelve a intentarlo. | There are saved fuel refuels and this type does not allow them. Correct the ones logged by mistake or delete the ones you do not need, and try again. |
| `stats.metrics.consumptionFuel` | Consumo medio de combustible | Average fuel consumption |
| `stats.metrics.consumptionElectricity` | Consumo eléctrico medio | Average electric consumption |
| `stats.metrics.consumptionBasis` | Sobre toda la distancia recorrida, con cualquier energía | Over all the distance driven, on either energy |
| `stats.metrics.energyCostPerDistance` | Combustible y cargas por {{unit}} | Fuel and charges per {{unit}} |
| `stats.metrics.energyCostHint` | Combustible {{fuel}} · cargas {{electricity}} | Fuel {{fuel}} · charges {{electricity}} |
| `stats.metrics.totalCostHint_phev` | Compra {{purchase}} · combustible {{fuel}} · cargas {{electricity}} · mantenimiento {{maintenance}} · otros gastos {{expenses}} | Purchase {{purchase}} · fuel {{fuel}} · charges {{electricity}} · maintenance {{maintenance}} · other expenses {{expenses}} |
| `stats.metrics.totalCostHint_phevNoPurchase` | Combustible {{fuel}} · cargas {{electricity}} · mantenimiento {{maintenance}} · otros gastos {{expenses}} | Fuel {{fuel}} · charges {{electricity}} · maintenance {{maintenance}} · other expenses {{expenses}} |
| `stats.pending.consumptionElectricity` | Hacen falta dos cargas completas sin cargas olvidadas entre ellas | Needs two full charges with no missed charge between them |
| `stats.charts.consumptionFuel` | Consumo de combustible por tramo | Fuel consumption per segment |
| `stats.charts.consumptionElectricity` | Consumo eléctrico por tramo | Electric consumption per segment |
| `stats.series.fuelAndCharges` | Combustible y cargas | Fuel and charges |
| `stats.empty.consumptionElectricity` | Hacen falta dos cargas completas sin cargas olvidadas entre ellas para ver el consumo. | Needs two full charges with no missed charge between them to show the consumption. |

El combustible de un PHEV reutiliza `stats.pending.consumption` y `stats.empty.consumptionBySegment`.

## Decisiones a validar (Gate 1)

| # | Decisión | Alternativa descartada y motivo |
|---|---|---|
| 1 | Un repostaje nuevo propone «Combustible», como la API | Proponer la última energía usada: ahorra un toque a quien enchufa mucho, pero el valor inicial cambia de una vez a otra. No proponer ninguna: un toque más siempre y campos sin unidad hasta elegir |
| 2 | Radios nativos al principio del formulario | `Select`: ya existe, pero esconde una opción y pide dos toques. Dos botones, «Añadir repostaje» y «Añadir carga»: no resuelve la edición |
| 3 | Al editar se puede cambiar la energía | Solo al crear: los kWh apuntados como litros solo se corregirían por la API o borrando y repitiendo el repostaje |
| 4 | Cambiar la energía conserva los números | Vaciarlos: obligaría a reescribir justo en el caso de la decisión 3 |
| 5 | El error al salir de PHEV se explica en el campo, tras el intento | Desactivar los tipos no admitidos: habría que cargar los repostajes en la edición del vehículo |
| 6 | Dos gráficos de consumo | Uno con dos líneas y dos ejes: litros y kWh no son comparables y sus tramos no coinciden en fechas |
| 7 | El gasto por mes suma combustible y cargas, con la serie renombrada | Dos series: la API no separa ese gasto (fuera de alcance en #127) y habría que ampliar el contrato |
| 8 | Un eléctrico puro sigue con «Depósito lleno» y «Repostaje» | Darle los textos de carga: es mejor texto, pero el acceptance pide que los demás tipos no cambien. Serían pocos cambios en otra feature |
| 9 | La sección y su botón siguen llamándose «Repostajes» y «Añadir repostaje» en un PHEV | «Repostajes y cargas»: más largo en móvil, y la elección se ve al abrir el formulario |

## Riesgos

- **CSV en un PHEV.** Salvo las filas eléctricas de Drivvo, el asistente guarda todo como combustible, también los kWh de un CSV genérico, y no lo avisa. Se corrige editando cada repostaje. Queda para #140 `csv-import-energy`.
- **Corrección uno a uno.** No hay edición en bloque; con muchas cargas mal apuntadas es tedioso.
- **Una carga guardada como combustible por descuido** (decisión 1). La unidad del campo y la fila de la lista lo dejan a la vista, y se corrige editando.
- **Regresión en los demás vehículos.** Los tests actuales de `features/{fuel,stats}` deben pasar sin cambiar sus aserciones; solo pueden cambiar las llamadas a `defaultsFrom`, por el parámetro nuevo.
- **CPU.** Ninguna task necesita carga alta: Vitest, en una ejecución a la vez y con 4 workers como máximo; el E2E, un solo archivo con `--workers=1`, más un `pnpm build`.

## Fuera de alcance

- Cargas gratuitas (precio 0), cargas sin odómetro y previsión de costes (#123).
- Elegir la energía en el asistente CSV (#140), editar repostajes en bloque y filtrar la lista por energía.
- Separar las cargas en el gasto por mes.
