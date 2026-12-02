# Review — #99 integer-input-decimals

**Veredicto:** APPROVED

Feature `sdd: false`: sin `specs/`, así que la revisé contra los `acceptance` de `feature_list.json` (docs/sdd.md:26).

## Trazabilidad acceptance ↔ tests
- A1 (decimales rechazados con error de campo, sin llamar a la API): [x]
  - `apps/web/src/features/vehicles/numbers.test.ts` › `rejects %j…`: «1.5», «1,5», «12.34», «1.2345», «0.500», mezclas → `NaN`.
  - `apps/web/src/features/schedules/schedule-form.test.tsx` › `rejects decimals in the whole-number fields without calling the API`: tres alertas «Introduce un número válido.», `aria-invalid` en los tres campos, el diálogo sigue abierto y no hay POST.
  - `apps/web/src/features/vehicles/odometer-form.test.tsx` › `rejects a decimal reading on the field without calling the API`: alerta, `aria-invalid` y ningún POST.
  - `fuel/form.test.ts` y `maintenance/form.test.ts` › `reads thousands separators in the odometer and rejects decimals`: el error cae en `odometer` con el mensaje exacto.
- A2 (los separadores de miles se siguen aceptando): [x] `numbers.test.ts` › `accepts the thousands separators of %j` (los cuatro ejemplos del acceptance, además de ’, NBSP y varios grupos); `schedule-form.test.tsx` › `accepts thousands separators…` comprueba el cuerpo del POST (12345, 1234, 1234567); `odometer-form.test.tsx` › `accepts a reading typed with thousands separators` comprueba `value: 132480` en el POST; fuel y maintenance comprueban el valor parseado.
- A3 (tests de parser, reglas y odómetro): [x] los anteriores.
- A4 (el parser de documentos no cambia): [x] en `apps/web/src/features/documents/form.ts` solo cambia el comentario de `parseWholeNumber`, que ahora es correcto; la función es idéntica y sus tests siguen en verde.
- A5 (arnés): [x] `pnpm harness --full` en verde (db 3, api 853, web 1012).

## Tasks
- No aplica (sin `tasks.md`, `sdd: false`).

## Checkpoints
- C1: [x] arnés en verde, solo #99 activa (`in_progress`), rama `feat/integer-input-decimals`.
- C2: [x] no aplica la parte del spec (`sdd: false`); cada acceptance tiene un test real que he leído.
- C3: [x] el diff se limita a `numbers.ts`, al comentario de documentos, a los tests de los formularios afectados y al rastro del harness. No hay refactors ajenos.
- C4: [x] solo web y dentro de `features/`; no hay textos nuevos (reutiliza el mensaje de zod que ya existía en es/en) ni cambios en API o BD.
- C5: [x] sin `any`, `@ts-ignore`, `console.log` ni TODOs.
- C6: [x] harness en verde; los tests afirman valores y payloads concretos. No cambia la UI, así que no hacen falta capturas.
- C7: [x] `impl_integer-input-decimals.md` incluye los archivos, el mapa acceptance → test y la verificación; `current.md` está al día; PLAN.md no cambia (no cierra fase).

## Hallazgos
No hay ninguno bloqueante.

Comparé con un script del scratchpad la versión anterior y la nueva de `parseInteger`:
- Se mantienen igual: espacios al inicio y al final, tabuladores y saltos de línea, NBSP inicial o final, «007», «0», «00», cadenas vacías o solo con espacios (→ null) y números muy largos (mismo `Number(...)` que antes; `z.number().max(...)` sigue rechazándolos, «1»×400 → Infinity igual que antes).
- Los valores de edición se rellenan con `String(value)` (`fuel/form.ts:71,81`), sin agrupar, así que reeditar no produce entradas que ahora se rechacen.

## Avisos para el humano (no bloquean)
1. Hay entradas que antes valían y ahora se rechazan con el error del campo, nunca en silencio:
   - «12  345» (doble espacio);
   - separadores mezclados como «1 234 567» (espacio normal + NBSP);
   - «01.234» y «0.500» (cero inicial con separador);
   - «1 2 3 4» (grupos que no son de 3).

   Me parece razonable, y el impl justifica lo de «0.500», pero cambia el comportamiento. Si pegar números con espacios mezclados resulta ser un caso real, se podría normalizar `\s+` → ' ' antes de validar.
2. En `vehicle-form.tsx` (año y odómetros) no hay un test nuevo de decimales. Usa el mismo `pipe` a `z.number()` y el acceptance A3 solo pide reglas y odómetro, así que no bloquea.
3. «1.234» y «1,234» siguen valiendo 1234 en cualquier idioma, como pide el acceptance, aunque en inglés «1.234» pueda ser un decimal.

## Cambios requeridos
Ninguno.
