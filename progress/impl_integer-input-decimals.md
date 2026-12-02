# Implementación: integer-input-decimals (#99)

Feature `sdd: false`, sin spec: guiada por los `acceptance` de `feature_list.json`.

## Cambios por archivo

- `apps/web/src/features/vehicles/numbers.ts`: `parseInteger` reescrito. Tras `trim()`:
  - vacío → `null`;
  - solo dígitos → el número (como antes, sin límite de longitud);
  - con separadores → debe casar `^[1-9]\d{0,2}([.,'’]|\s)\d{3}(?:\1\d{3})*$`: primer grupo de 1–3 dígitos, resto de exactamente 3, y el mismo separador en todo el número (backreference);
  - cualquier otra cosa → `NaN`. «1.5», «1,5», «12.34», «1.2345», «1.234,567» → NaN. `parseDecimal` no cambia.
- `apps/web/src/features/documents/form.ts`: solo el comentario de `parseWholeNumber`, que decía que `parseInteger` lee «1.5» como 15 (ya falso). El parser de días de aviso no cambia.
- Tests:
  - `apps/web/src/features/vehicles/numbers.test.ts`: casos de miles aceptados y de decimales/formatos mixtos rechazados.
  - `apps/web/src/features/schedules/schedule-form.test.tsx`: dos tests nuevos (decimales rechazados sin POST; miles aceptados y enviados).
  - `apps/web/src/features/vehicles/odometer-form.test.tsx`: dos tests nuevos (decimal rechazado sin POST; «132.480» enviado como 132480).
  - `apps/web/src/features/fuel/form.test.ts` y `apps/web/src/features/maintenance/form.test.ts`: un test de schema cada uno (miles aceptados en odómetro, decimal → error del campo `odometer`).

## Usos de parseInteger revisados

Todos pasan el resultado a un `z.number()` (con `pipe` o `preprocess`), que convierte `NaN` en el error de campo «Introduce un número válido.» y bloquea el submit:
- reglas (`schedules/form.ts`, `integerText`): meses, distancia, días/distancia de aviso, último odómetro;
- odómetro (`vehicles/odometer-form.tsx`);
- repostajes (`fuel/form.ts`, `odometerValueSchema`);
- mantenimientos (`maintenance/form.ts`);
- vehículos (`vehicles/vehicle-form.tsx`, `numeric()`): año, odómetro de compra y actual. Sin test nuevo: mismo `pipe` a `z.number()` que el resto.

## Trazabilidad (acceptance → test)

| Acceptance | Test |
|---|---|
| A1 decimales rechazados con error de campo sin API | `numbers.test.ts › rejects %j…`; `schedule-form.test.tsx › rejects decimals in the whole-number fields without calling the API`; `odometer-form.test.tsx › rejects a decimal reading on the field without calling the API`; `fuel/form.test.ts` y `maintenance/form.test.ts › reads thousands separators in the odometer and rejects decimals` |
| A2 miles aceptados | `numbers.test.ts › accepts the thousands separators of %j…` (+ casos previos «132.480», «132,480», «132 480»); `schedule-form.test.tsx › accepts thousands separators in the whole-number fields` («12 345», «1,234», «1'234'567») y `creates a schedule…` («15.000»); `odometer-form.test.tsx › accepts a reading typed with thousands separators`; tests de fuel/maintenance |
| A3 tests de parser, reglas y odómetro | los anteriores |
| A4 documentos sin cambios | `documents/form.ts` solo cambia un comentario; sus tests existentes siguen en verde |
| A5 harness | abajo |

## pnpm harness --full

Lint, typecheck y tests en verde: db 3/3, api 853/853, web 1012/1012 (129 ficheros). `[OK] Arnés en verde.`

## Desviaciones y decisiones

- Si hay separadores, el primer grupo no puede empezar por 0: «0.500» o «0,500» son casi seguro decimales y se rechazan. Sin separadores, «007» sigue valiendo 7, como antes.
- Separador coherente: «1.234,567» o «1,234.567» se rechazan (mezcla de tipos). Cualquier espacio en blanco vale como separador (incluido NBSP), pero tiene que ser el mismo en todo el número.
- Sin UI nueva, así que no hay capturas.
