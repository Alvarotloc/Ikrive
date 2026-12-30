# Review — #128 plug-in-hybrid-web

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests

Rutas desde `apps/web/src/`. **F** `features/fuel/form.test.ts` · **D** `features/fuel/fuel-log-form.test.tsx` · **L** `features/fuel/fuel-logs-section.test.tsx` · **V** `features/vehicles/vehicle-save-errors.test.tsx` · **S** `features/stats/vehicle-stats-section.test.tsx` · **M** `features/mobile/local-mode.test.tsx` · **I** `i18n/locales.test.ts`

- R1: [x] D:453, D:585 (grupo con su nombre y los dos radios, al crear y al editar)
- R2: [x] D:410 (gasolina y eléctrico: sin radios y sin `energy` en el cuerpo), F:155 (todos los tipos salvo PHEV)
- R3: [x] F:143, D:453
- R4: [x] F:147 (las dos energías), D:585
- R5: [x] D:465 (L y gal → kWh y vuelta)
- R6: [x] D:491 (los siete campos y «Calculado», que sigue recalculándose)
- R7: [x] D:517 y D:560 (cuerpo exacto del POST y del PATCH), D:544
- R8: [x] D:465, D:585
- R9: [x] L:138 (una fila en L y otra en kWh)
- R10: [x] L:138, L:186
- R11: [x] L:148 (distintivo, acciones, confirmación y aviso de borrado), D:517 y D:560 (avisos de guardado)
- R12: [x] V:126 (gasolina y eléctrico: texto exacto, `aria-invalid`, descripción accesible, foco, valores conservados, sin toast), V:161 (500 y 400 en otro campo → toast genérico). La API y el modo local devuelven la ruta `fuelType` que espera el formulario
- R13: [x] S:747 (métrico e imperial)
- R14: [x] S:786 (falta cada energía y la otra se mantiene)
- R15: [x] S:747
- R16: [x] S:811 (cinco figuras y el tooltip de cada energía en su unidad)
- R17: [x] S:786
- R18: [x] S:830, S:854
- R19: [x] S:830 (con y sin precio de compra)
- R20: [x] S:865 (leyenda y tooltip)
- R21: [x] S:715 (gasolina y eléctrico: tarjetas, gráficos, unidad del tooltip, desglose y ningún texto de PHEV) y los tests anteriores del archivo
- R22: [x] M:621 (fila en kWh, `electricity` en la base local, `fetch` sin llamadas)
- R23: [x] I:52, I:32

**Mutaciones:** 25 cambios que rompen R2–R9 y R11–R22, uno a uno y en una copia fuera del repo. En los 25 falla al menos un test. R1, R10 y R23 se han comprobado leyendo los tests; R10, además, con la mutación de R2, que hace fallar L:186.

**Tests anteriores:** en los archivos de test, el diff solo quita importaciones y las tres llamadas a `defaultsFrom`, que ahora llevan `fuelType`. Ninguna aserción cambia.

## Tasks
- T1..T15: [x]

## Checkpoints
- C1: [x] `pnpm harness` repetido: código 0, una feature activa, rama correcta
- C2: [x]
- C3: [x] con la desviación `items-start`, valorada abajo
- C4: [x] solo web; no hay cambios de API, BD ni dominio
- C5: [x]
- C6: [x] `pnpm harness --full` del leader: código 0 (6, 420, 3, 1032 y 1311 tests, según su registro). Ningún archivo de código, tests o specs es posterior al registro, así que no se ha repetido
- C7: [x] `docs/PLAN.md` no necesita cambios: ni cierra la fase ni cambia una decisión

## Hallazgos

Ninguno que bloquee.

**Desviación `items-start`** (`features/vehicles/vehicle-form.tsx:110`): aceptada. Es una clase en la rejilla que contiene el campo de R12 y evita que el mensaje largo estire «Tipo». Afecta al formulario de cualquier vehículo, pero solo se nota cuando un campo muestra un error y su vecino no.

**Capturas:** miradas 16 de las 24, entre ellas todas las que el implementer no cita. Unidades, textos, contraste en oscuro y ajuste de línea en móvil, correctos.

## Avisos para el humano (no bloquean)

- En un móvil de 390×844, con «Carga eléctrica» y un valor calculado, el botón «Guardar» queda cortado por abajo y hay que desplazar el diálogo.
- El E2E no se ha repetido tras añadir `items-start`. El riesgo es mínimo: es solo CSS y ese E2E no usa el formulario del vehículo. No lo he ejecutado yo; el resultado 3 de 3 es del implementer.
- La interfaz en inglés no se ha mirado en pantalla, ni se ha probado en un teléfono Android, Safari o Firefox.

## Cambios requeridos

Ninguno.
