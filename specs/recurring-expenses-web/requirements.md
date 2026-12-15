# Requirements — recurring-expenses-web

> Feature 121 (fase 10). Interfaz de los gastos recurrentes cuya API, job, `DataSource` local y export/import hizo #120 (`specs/recurring-expenses-api/`), y renovación de documentos (#90, `specs/vehicle-documents-web/`) con su coste como gasto.
> «Formulario» = diálogo de alta o edición de gasto. «Casilla» = casilla «Gasto recurrente». «Intervalo» = campo «Repetir cada (meses)». «Fin» = campo «Hasta (opcional)». «Serie» = gasto con `recurrenceMonths` no null. «Renovación» = diálogo «Renovar documento». «Coste» = campo de importe de la renovación. «Hoy» = `todayIso()`. «Modo local» = `dataSource()` en modo «En este teléfono».

## Formulario de gastos

## R1
El sistema DEBE mostrar en el formulario la casilla y, solo mientras está marcada, el intervalo (propuesto `12` al crear) y el fin (vacío al crear).

## R2
CUANDO el usuario guarda un alta con la casilla marcada, el sistema DEBE enviar `dataSource().expenses.create` con los campos de hoy más `recurrenceMonths` (entero) y `recurrenceEndDate` (vacío como `null`).

## R3
CUANDO el usuario guarda un alta con la casilla desmarcada, el sistema DEBE enviar el mismo cuerpo que hoy, sin `recurrenceMonths` ni `recurrenceEndDate`.

## R4
SI la casilla está marcada y el intervalo está vacío o no es un entero de 1 a 120 ENTONCES el sistema DEBE marcar el intervalo con `aria-invalid="true"` y su mensaje en `role="alert"` sin llamar a la API.

## R5
SI la casilla está marcada y el fin es anterior a la fecha del gasto ENTONCES el sistema DEBE marcar el fin con `aria-invalid="true"` y el mensaje `expenses.errors.recurrenceEnd` sin llamar a la API.

## R6
SI guardar responde 400 con `errors` en la ruta `recurrenceEndDate` ENTONCES el sistema DEBE mostrar `expenses.errors.recurrenceEnd` en el fin y mantener el formulario abierto.

## R7
CUANDO el usuario edita una serie, el sistema DEBE abrir el formulario con la casilla marcada y el intervalo y el fin guardados.

## R8
CUANDO el usuario guarda la edición de una serie con la casilla marcada, el sistema DEBE enviar `dataSource().expenses.update` con los campos de hoy más `recurrenceMonths` y `recurrenceEndDate` (vacío como `null`).

## R9
CUANDO el usuario desmarca la casilla de una serie y guarda, el sistema DEBE enviar `recurrenceMonths: null` y `recurrenceEndDate: null`.

## R10
CUANDO el usuario guarda la edición de un gasto que no es serie con la casilla desmarcada, el sistema NO DEBE enviar `recurrenceMonths` ni `recurrenceEndDate` (el cuerpo es el de hoy).

## Lista de gastos

## R11
MIENTRAS un gasto es serie y tiene `nextRecurrenceDate`, el sistema DEBE mostrar en su fila un icono de repetición y «Cada {n} meses · Siguiente: {fecha}», con la fecha del DTO sin recalcularla.

## R12
MIENTRAS un gasto es serie y su `nextRecurrenceDate` es null, el sistema DEBE mostrar en su fila el icono y «Cada {n} meses · Sin más repeticiones».

## R13
MIENTRAS un gasto no es serie (también las copias generadas por el job), el sistema NO DEBE mostrar en su fila indicación de recurrencia.

## Renovación con coste

## R14
CUANDO el usuario abre la renovación, el sistema DEBE mostrar el coste, opcional y vacío, además de los campos de hoy.

## R15
MIENTRAS el coste tiene texto, el sistema DEBE mostrar, editables, la categoría (propuesta por R16), el título (propuesto: el título del documento), la casilla (desmarcada) con su intervalo (propuesto `12`) y un aviso de que un gasto recurrente ya existente de este documento se duplicaría.

## R16
El sistema DEBE proponer la categoría del gasto con una función pura de `packages/shared` según el tipo de documento: `insurance` → `insurance`, `registration` → `tax`, `inspection` → `other`, `other` → `other`.

## R17
CUANDO el usuario confirma una renovación válida con coste, el sistema DEBE enviar primero `dataSource().documents.update` solo con `expiryDate` y después `dataSource().expenses.create` con `date` = hoy, la categoría, el título (vacío como `null`), el coste y, si la casilla está marcada, `recurrenceMonths`.

## R18
CUANDO el usuario confirma una renovación con el coste vacío, el sistema DEBE enviar únicamente `dataSource().documents.update` con `expiryDate`, sin crear ningún gasto (como `vehicle-documents-web` R25).

## R19
SI el coste tiene texto y no es un importe positivo válido, el título supera 120 caracteres o la casilla está marcada con un intervalo que no es un entero de 1 a 120 ENTONCES el sistema DEBE marcar el campo con `aria-invalid="true"` y su mensaje en `role="alert"` sin llamar a la API.

## R20
SI la renovación del documento falla ENTONCES el sistema DEBE mostrar el error genérico, mantener el diálogo abierto y no crear el gasto ni subir archivos.

## R21
SI la creación del gasto falla después de renovar el documento ENTONCES el sistema DEBE conservar la renovación, mostrar un aviso que remite a «Otros gastos», subir los archivos nuevos y cerrar el diálogo.

## R22
CUANDO se crea el gasto de una renovación, el sistema DEBE invalidar `queryKeys.vehicles.detail(vehicleId)`, de modo que gastos, estadísticas y documentos se vuelvan a pedir.

## R23
CUANDO una renovación con coste termina con el gasto creado, el sistema DEBE mostrar «Documento renovado y gasto añadido» en lugar de «Documento renovado».

## R24
CUANDO la app nativa reabre una renovación recuperada tras morir con la cámara abierta, el sistema DEBE restaurar coste, categoría, título, casilla e intervalo como estaban, o el coste vacío si la captura pendiente no los trae (guardada por una versión anterior).

## Modos, textos y cierre

## R25
MIENTRAS está activo el modo local, el sistema DEBE crear una serie y mostrar su siguiente fecha en la lista sin ninguna petición HTTP.

## R26
MIENTRAS está activo el modo local, el sistema DEBE renovar un documento con coste y crear su gasto en el teléfono sin ninguna petición HTTP.

## R27
El sistema DEBE definir en `es` y en `en` todos los textos nuevos.

## R28
El sistema DEBE pasar `pnpm harness --full` en verde.

## Cobertura del acceptance

| Criterio de `feature_list.json` | Requirements |
|---|---|
| El formulario de gastos permite indicar el intervalo y la fecha de fin, y la lista distingue los gastos recurrentes y muestra su siguiente fecha | R1–R13 |
| Al renovar un documento se puede indicar un coste y se crea un gasto con la categoría propuesta según el tipo de documento (editable) y la fecha de la renovación | R14–R17, R19–R24 |
| Renovar sin coste se comporta como hoy | R18 |
| Funciona en servidor y en modo local | R25, R26 (servidor: los tests con `mockApi` de R1–R24) |
| Tests de componente cubren el formulario recurrente y la renovación con y sin coste | R1–R10, R14–R21, R23 (tests de T5, T10, T13) |
| Todos los textos existen en es y en | R27 |
| pnpm harness --full pasa en verde | R28 |

La «fecha de la renovación» es hoy: la renovación no guarda ninguna fecha propia y la nueva caducidad es futura, que los gastos rechazan (ver `design.md`, decisión 4). R24 sale de #81 / `vehicle-documents-web` R18.
