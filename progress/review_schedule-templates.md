# Review — #136 schedule-templates

**Veredicto:** APPROVED

Sin bloqueantes. Los tests y las mutaciones se ejecutaron en una copia (`/tmp/claude-1000/s/215616212467/scratchpad/review136-On2LLR`), una ejecución a la vez y con `--maxWorkers=4`.

## Trazabilidad requirements ↔ tests

**ST** `packages/shared/src/domain/schedule-templates.test.ts`; **SU** y **SF** `apps/web/src/features/schedules/suggestions.test.ts` y `suggestions-form.test.tsx`; **SS** `schedules-section.test.tsx`; **LM** `apps/web/src/features/mobile/local-mode.test.tsx`. «Mutado»: he roto el requirement en la copia y falla al menos un test.

- R1: [x] ST:91 (los 5 tipos × 8 combustibles; tabla escrita a mano en el test). Mutado
- R2: [x] ST:111. Mutado
- R3: [x] ST:133 (valores exactos, múltiplos de 1.000), SF:189. Mutado
- R4: [x] ST:159 (leído, sin mutar)
- R5: [x] ST:184 (km, mi, 1 mes, 800 km, sin intervalo). Mutado
- R6: [x] ST:198, SU:86, SU:99. Mutado de tres formas, incluida la de omitir la fecha y dejar que se use la compra
- R7: [x] SF:416, LM:596. Mutado
- R8, R9: [x] SS:232 (activo con `href`; archivado y vendido sin enlace). Mutado R9
- R10: [x] SF:257 (con una fila marcada, 0 `POST`). Mutado
- R11, R12, R17: [x] SF:146. Mutados
- R13: [x] SF:198 (leído, sin mutar)
- R14, R15: [x] SF:224 (con y sin kilometraje). Mutados
- R16: [x] SF:241. Mutado
- R18: [x] SF:268 (cuerpos exactos, con una fila marcada y desmarcada). Mutado
- R19: [x] SF:327 (en inglés). Mutado
- R20: [x] SF:337, SU:61, SU:52 (leídos, sin mutar)
- R21: [x] ST:167, SU:72, SF:337. Mutado
- R22: [x] ST:219 (toda sugerencia, con y sin lectura, en km y mi), LM:596 (compra de 2018, estado `ok` con SQLite real) y E2E. Mutado
- R23: [x] SF:268 (ruta y títulos en la ficha; leído, sin mutar)
- R24: [x] SF:369, SF:402. Mutado de tres formas: no desmarcar, no detenerse y no recargar
- R25: [x] LM:596 (dos planes en la base local, `fetchMock` sin llamadas; leído, sin mutar)
- R26: [x] `apps/web/src/i18n/locales.test.ts:87` (leído, sin mutar)

Son 25 mutaciones y ninguna sobrevive.

## Comprobaciones pedidas

- **Tabla:** cotejada celda a celda con `design.md` (categoría, combustibles, meses y km por tipo): coincide, también en los guiones.
- **Textos:** 58 comparados por script con `design.md` (títulos, pistas y `schedules.suggestions`, en es y en): 0 diferencias. Incluye «Revisión de la batería de 12 V».
- **R6 y R22:** la web envía siempre las dos claves de la última vez. `scheduleDefaults` conserva el `null` explícito, así que la compra no interviene ni en el servidor ni en local.
- **`form.ts`:** mismo comportamiento. `hasScheduleInterval` equivale a la condición anterior para `number | null`; los campos, la ruta y el texto del error no cambian. `form.test.ts` no está en el diff.
- **Tests anteriores:** en `schedules-section.test.tsx` y `maintenance-form.test.tsx` solo cambia el montaje, con router; ninguna aserción. En el E2E de alta se añade el paso por «Ahora no».

## Desviaciones del implementer

1. **`z.object` en vez de `z.record`:** aceptada. Las filas sin marcar siguen sin validarse (SU:52).
2. **`<fieldset>` con `aria-labelledby`:** aceptada; mismo rol, y los tests lo buscan como `group`.
3. **Error sin esperar a la recarga:** aceptada. Los planes creados se desmarcan sin depender de ella. Lo he probado con un test temporal en la copia: falla el segundo de tres, la recarga no responde nunca y se hace doble clic en reintentar. Se envían solo los dos que faltan, una vez cada uno, y la ficha muestra los planes tras una recarga nueva. Lo único antiguo es que «Ya tienes…» tarda en aparecer en la fila ya creada.
4. **`maintenance-form.test.tsx`:** necesaria, porque la sección ahora tiene un enlace.
5. **Servidores lanzados a mano:** aceptada; es el mismo entorno de desarrollo.

## Tasks

- T1..T17: [x]

## Checkpoints

- C1: [x] `pnpm harness` ejecutado por mí: verde, una feature activa y rama correcta
- C2: [x]
- C3: [x] El commit del spec incluye también el alta de #141 en el backlog, que consta en `progress/current.md`
- C4: [x] Sin cambios en API ni BD; datos con `dataSource()`; dominio puro en `packages/shared`
- C5: [x]
- C6: [x] `pnpm harness --full` no lo he repetido: he leído el registro del leader (`full136.log`, verde; 6, 429, 3, 1032 y 1333 tests) y ningún fichero de `apps/`, `packages/` o `docker/` es posterior. He mirado las 18 capturas: sin desbordes ni textos cortados en claro, oscuro y 360 px
- C7: [x]

## Hallazgos

Ninguno que bloquee.

## Avisos para el humano (no bloquean)

1. **Plan que no avisa nunca.** En un vehículo sin kilometraje, si se borran los meses y se deja solo la distancia sin «Última vez (km)», el plan se guarda «Al día» y no vence ni por fecha ni por km hasta registrar un mantenimiento vinculado con km o editarlo. El texto de la pantalla («solo se contará por fecha») no lo cubre. Es coherente con el spec y solo ocurre quitando los meses a mano.
2. **Respuesta perdida.** Si el servidor crea el plan pero la respuesta no llega, reintentar lo duplica. Es el riesgo ya aceptado en `design.md`.
3. **URL directa en un vehículo vendido o archivado.** El enlace se oculta (R9), pero la página se abre si se escribe la dirección, y permite añadir planes. El spec no lo prohíbe.
4. **Sin probar:** la APK o un teléfono real, Safari y Firefox. El resto de los E2E queda para la CI del PR; el E2E de vehículos lo ejecutó el implementer, yo no lo he repetido.

## Cambios requeridos

Ninguno.
