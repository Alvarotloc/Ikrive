# Requirements — data-import-strict-schemas

> Feature #98. El esquema del zip (`dataExportSchema`, el que valida `data.json` en `POST /api/me/import`) aplica a cada entidad los límites de su esquema de creación, reutilizándolos. «Límites de creación» = longitud, rango y formato de los campos del esquema `create…` de la entidad (o, sin esquema zod de creación, la regla de la subida normal).

## Límites por entidad

## R1
El sistema DEBE validar cada vehículo de `data.json` con los límites de los campos de `createVehicleSchema` (sin `currentOdometer`): `make`/`model` 1–60, `name` ≤ 60, `version` ≤ 80, `year` 1886–2100, `plate` ≤ 20, `vin` ≤ 17, `notes` ≤ 2000, `purchasePrice` dinero, `purchaseOdometer` odómetro, `type`/`fuelType` de su enum.

## R2
El sistema DEBE validar cada lectura de odómetro de `data.json` con los límites de `createOdometerReadingSchema` (`date` ISO, `value` 0–9 999 999).

## R3
El sistema DEBE validar cada programación de mantenimiento de `data.json` con los límites de los campos de `createMaintenanceScheduleSchema` (`title` 1–120, `intervalMonths` 1–240, `intervalDistance` 1–1 000 000, `warnDays` 0–365, `warnDistance` 0–100 000, `lastDoneOdometer` odómetro) y con su regla de que haya al menos un intervalo.

## R4
El sistema DEBE validar cada registro de mantenimiento de `data.json` con los límites de `createMaintenanceRecordSchema` (`title` 1–120, `description` ≤ 2000, `workshop` ≤ 120, `cost` dinero, `odometer` odómetro).

## R5
El sistema DEBE rechazar en `data.json` un adjunto cuyo `originalName` tenga más de `MAX_FILE_NAME_LENGTH` (255) caracteres, contados en code points como en la subida normal.

## R6
El sistema DEBE validar cada repostaje de `data.json` con los límites de los campos de `createFuelLogSchema` (`quantity` > 0 y ≤ 10 000, `totalPrice` y `pricePerUnit` > 0 y ≤ 1 000 000 000, `odometer` odómetro).

## R7
El sistema DEBE validar cada gasto de `data.json` con los límites de `createExpenseSchema` (`title` ≤ 120, `description` ≤ 2000, `cost` > 0 y ≤ 1 000 000 000).

## R8
El sistema DEBE validar cada documento de vehículo de `data.json` con los límites de `createVehicleDocumentSchema` (`title` 1–120, `warnDays` 0–365, `notes` ≤ 2000, `type` de su enum).

## R9
El sistema DEBE validar los ajustes de `data.json` con `userSettingsSchema` (`currency` de 3 letras, `odometerReminderWeekday` 0–6 o `null`, `reminderHour` 0–23).

## R10
El sistema DEBE validar la `config` de cada canal de `data.json` con el esquema de configuración de creación de su tipo sin `token` (URL `http(s)` sin credenciales y ≤ 2048, `topic`/`key` con el formato de slug, `tag` ≤ 128).

## R11
El módulo del esquema del zip (`packages/shared/src/schemas/data-export.ts`) NO DEBE declarar límites propios de longitud o rango (`.max(` / `.length(`): los toma de los esquemas de creación.

## Errores y atomicidad

## R12
SI un valor de cualquier entidad de `data.json` incumple los límites de R1–R10 ENTONCES el sistema DEBE responder 400 `application/problem+json` con la ruta del campo en `errors[].path` (p. ej. `vehicles.0.fuelLogs.0.quantity`).

## R13
SI `data.json` incumple los límites de R1–R10 ENTONCES el sistema NO DEBE crear filas en la BD ni ficheros en `DATA_DIR/uploads`.

## R14
SI un canal de `data.json` tiene `hasToken: true` o su tipo exige un token que el zip no trae (`gotify`) ENTONCES el sistema DEBE omitirlo y contarlo en `skipped.notificationChannels`, sin rechazar el import.

## Compatibilidad

## R15
CUANDO se importa en otra cuenta, con la misma moneda y unidades, un zip exportado por la versión actual con cada campo de texto y número en su máximo de creación, el sistema DEBE responder 201 y guardar los valores sin cambios.

## R16
CUANDO se importa un zip v1 cuyos vehículos no tienen las claves `expenses` ni `documents`, el sistema DEBE importarlo con cero gastos y cero documentos.

## R17
CUANDO la cuenta tiene datos que incumplen los límites de creación (p. ej. un precio de repostaje calculado > 1 000 000 000), el sistema DEBE generar el export igualmente, sin error.

## R18
CUANDO se construye el export, el sistema NO DEBE incluir en la `config` de un canal claves distintas de las de su tipo sin `token`.

## Acceptance → requirements

| Acceptance (`feature_list.json` #98) | Requirements |
|---|---|
| Cada esquema de export de vehículos, lecturas, reglas, mantenimientos, adjuntos, repostajes, gastos, documentos, ajustes y canales reutiliza los límites de su esquema de creación y no los duplica | R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11 |
| Un zip con un valor fuera de rango en cualquier entidad responde 400 con la ruta del campo en `errors` y no escribe nada en la BD ni en disco | R12, R13 |
| Un zip exportado por la versión actual, con valores en los límites máximos, se reimporta sin errores (ida y vuelta) | R15, R17, R18 |
| Un zip v1 antiguo, sin gastos ni documentos, se sigue importando | R16 |
| Las URLs de los canales del zip pasan la misma validación que al crear un canal | R10, R12, R14 |
| `pnpm harness --full` pasa en verde | T13 |
