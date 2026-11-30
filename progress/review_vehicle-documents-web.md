# Review — #90 vehicle-documents-web

**Veredicto:** APPROVED (vuelta 2; la vuelta 1 fue CHANGES_REQUESTED por R30. Lo que sigue es la vuelta 1 sin cambios; la segunda está al final)

No he encontrado errores en el código de producción. Rechazo por un solo motivo: el test de R30 no comprueba la clave que exige el requirement (hallazgo 1). Se arregla solo con tests.

## Cómo se ha comprobado

Ejecutado u observado por mí:

- `pnpm harness --full`: exit 0. shared 328, db 3, api 426, web 875 (119 ficheros), e2e vitest 6, mobile 31; lint y typecheck en verde.
- `pnpm test:e2e` (con build de producción): exit 0, 10 de 10. El hash de `git status` y de `git diff HEAD` es el mismo antes y después.
- Diff y ficheros nuevos, salvo `en.json`/`es.json`, comparados con script (claves y valores contra `HEAD`). De `local-mode`, `notification-bell` y `camera-restore-handler` he leído el diff, no el resto del fichero.
- 22 mutaciones en una copia del repo en el scratchpad (borrada después). 20 sobre `documents`, `mobile`, `maintenance` y `schedules`: 19 detectadas y una superviviente (clave de adjuntos). Dos variantes de esa, con toda la suite web: sobreviven (875 de 875). No he pasado los E2E a las mutaciones.
- Tests existentes sin diff: de `maintenance-attachments` y `maintenance-form` he repasado casos y aserciones, y `schedules/add-to-calendar` entero; los del feed solo los he ejecutado (`apps/api` no tiene diff).
- Capturas: `light`, `dark`, `mobile`, `mobile-dark` y `en`, en montaje (no he abierto las de escritorio oscuro de renovación y calendario, ni los `m-*.png`).

Tomado del informe, sin repetir: las 10 mutaciones del implementer, la consola sin errores y el arranque de los servidores de T26.

No ejecutado: dispositivo Android (cámara, muerte del proceso, calendario nativo). Solo hay tests con plugins simulados.

## Trazabilidad requirements ↔ tests

Rutas en `apps/web/src/features/documents/` salvo indicación. CR = `../mobile/camera-restore-handler.test.tsx`; LM = `../mobile/local-mode.test.tsx:608`; CAL = `packages/shared/src/domain/calendar.test.ts`.

- R1: [x] `documents-section.test.tsx:83` (orden no alfabético ni por fecha)
- R2: [x] `documents-section.test.tsx:96` (tres estados que no casan con su fecha, con clase de variante)
- R3: [x] `documents-section.test.tsx:116` y `:96`
- R4: [x] `documents-section.test.tsx:152`
- R5: [x] `documents-route.test.tsx:88` (alerta, Reintentar y ficha ausente)
- R6: [x] `documents-section.test.tsx:159` (sold y archived, 5 acciones habilitadas)
- R7: [x] `form.test.ts:36`, `document-form.test.tsx:116`
- R8: [x] `document-form.test.tsx:129` (cuerpo exacto), `form.test.ts:65`
- R9: [x] `form.test.ts:82,88,97`, `document-form.test.tsx:144` (`aria-invalid`, alertas y cero escrituras)
- R10: [x] `document-form.test.tsx:177` (cuerpo PATCH exacto), LM
- R11: [x] `document-form.test.tsx:200` (alta y edición), `renew-form.test.tsx:174`
- R12: [x] `document-form.test.tsx:224,246` (quitar; orden de peticiones)
- R13: [x] `document-form.test.tsx:302`, `renew-form.test.tsx:187`
- R14: [x] `document-form.test.tsx:323`, `renew-form.test.tsx:211` (guardando y subiendo, Escape y Cancelar)
- R15: [x] `document-attachments.test.tsx:94,111,136,212`
- R16: [x] `document-attachments.test.tsx:188` (límite, 413 y 415), `document-form.test.tsx:287`
- R17: [x] `document-form.test.tsx:263`, `renew-form.test.tsx:159`, `document-attachments.test.tsx:170`
- R18: [x] CR:314, CR:334 y el test siguiente (renovación): valores, foto y nada guardado hasta «Guardar»
- R19: [x] CR:558 (4 casos)
- R20: [x] CR:409 (alta y renovación)
- R21: [x] `maintenance-attachments.test.tsx` y `maintenance-form.test.tsx`, sin diff; `e2e/tests/maintenance.spec.ts`
- R22: [x] `documents-section.test.tsx:142,176`
- R23: [x] `renew-form.test.tsx:98`
- R24: [x] `renew-form.test.tsx:108`, `form.test.ts:104`
- R25: [x] `renew-form.test.tsx:130,142` (cuerpo solo `expiryDate`)
- R26: [x] `renew-form.test.tsx:130` (ningún DELETE), LM, E2E
- R27: [x] `documents-section.test.tsx:191`
- R28: [x] `documents-section.test.tsx:219`
- R29: [x] `documents-section.test.tsx:236` (un GET más por mutación y estado nuevo)
- R30: [ ] ← `document-attachments.test.tsx:136,212` comprueban que la lista abierta se refresca, pero no la clave `documentAttachments(id, documentId)`. Hallazgo 1.
- R31: [x] CAL › `documentCalendarEvent` (31-dic, `VALUE=DATE`, fin exclusivo, es y en, UID)
- R32: [x] `add-to-calendar.test.tsx:51,71,89,109`
- R33: [x] `add-to-calendar.test.tsx:117`, CAL › `omits the vehicle page without a base URL`
- R34: [x] `documents-section.test.tsx:142`, CAL › `returns null without an expiry date`
- R35: [x] `../schedules/add-to-calendar.test.tsx` y tests del feed, sin diff; CAL solo añade
- R36: [x] `../notifications/notification-bell.test.tsx:184` (dos tipos, pathname)
- R37: [x] LM (filas, ficheros en el almacén y `fetchMock` sin llamadas)
- R38: [x] `documents-section.test.tsx:176`
- R39: [x] `e2e/tests/documents.spec.ts:64` (ejecutado)
- R40: [x] `e2e/tests/list-alignment.spec.ts:25` (ejecutado)
- R41: [x] `i18n/locales.test.ts:53,62` y paridad es/en

## Tasks

- T1..T27: [x]. `tasks.md` solo cambia las casillas.

## Verificaciones pedidas

- **Refactor (R21, R35):** `attachments-dialog.tsx` frente al original solo difiere en parámetros y claves; el efecto de restauración, el envío y los pendientes de `maintenance-form.tsx` son equivalentes. El menú de reglas conserva enlaces, opciones, popover y atributos. En `calendar.ts` el enlace se calcula igual; el feed no se toca.
- **Textos:** 20 claves movidas, con valor idéntico en es y en; ninguna clave conservada cambia de valor. es y en tienen las mismas claves. Ninguna clave literal usada sin definir. Las claves sin uso literal se usan por plantilla (`ATTACHMENT_TEXTS`, `fields`, `types`, `status`), sin huérfanas.
- **Tests existentes:** las líneas eliminadas son las cinco claves del design y la lista de `list-alignment.spec.ts`, que gana `documents.title`.
- **React Query:** en el código, los adjuntos de documentos (`…/documents/<id>/attachments`) y de mantenimientos (`…/maintenance/<id>/attachments`) no colisionan. Subir y borrar invalidan; cada subida correcta de un lote parcial invalida. Lo que falla es su cobertura (hallazgo 1).
- **Fallos parciales (R11–R14):** si falla guardar no se sube nada; si falla una subida el diálogo se cierra. Quitar el `disabled` de Guardar o el bloqueo de cierre rompe tests en los dos formularios.
- **Cámara (R18–R20):** los destinos no se solapan con los de facturas ni con la foto. Los esquemas `vehicle-photo`, `invoice` e `invoice-draft` no cambian, así que un fichero de captura antiguo sigue siendo válido (quitar `invoice` rompe tests).
- **Modo local:** R37 y R33 correctos; quitar la condición de `isLocalMode()` rompe tests.
- **Desviaciones:** el parser estricto de `warnDays` es necesario para R9 y está acotado a documentos. El texto inglés es correcto. T26 con servidores alternativos es aceptable: son los de desarrollo, con `DATA_DIR` temporal, y el puerto 3000 está en efecto ocupado.

## Checkpoints

- C1: [x]
- C2: [ ] R30 sin test suficiente; el resto, [x]
- C3: [x]
- C4: [x] (API y BD no aplican)
- C5: [x]
- C6: [x]
- C7: [x] (`docs/PLAN.md` ya recoge la feature; no cierra fase)

## Hallazgos

1. `apps/web/src/features/documents/document-attachments.test.tsx:136,212` — **R30 sin verificar.** El requirement nombra la clave `queryKeys.vehicles.documentAttachments(id, documentId)`, pero los tests solo miran que la lista abierta se refresque, y eso se cumple con cualquier clave que compartan consulta e invalidación. Con toda la suite web en verde sobreviven:
   - `attachmentsKey` devuelve `queryKeys.vehicles.attachments(…)` también para documentos: deja de ser hija de `documents(id)`, de lo que depende la decisión 7 del design.
   - `documentAttachments` pierde el `documentId`: todos los documentos del vehículo comparten caché y, al abrir «Archivos» de uno, se ven los del anterior hasta que responde el servidor, con sus botones de borrar.

## Avisos para el humano (no bloquean)

- El design dice que la vigencia se refresca «al volver a la ficha o a la ventana», pero `apps/web/src/main.tsx:17` tiene `refetchOnWindowFocus: false`: con la ficha abierta a medianoche, el estado sigue hasta volver a entrar. Ningún requirement lo exige.
- Se puede cerrar «Archivos» durante una subida (R14 solo cubre formulario y renovación). Es el comportamiento que ya tenían las facturas.
- Una captura `document-draft` recuperada abre el alta aunque el vehículo se haya vendido o archivado entretanto; lo mismo hace `invoice-draft`. R19 no lo contempla.
- En las reglas de mantenimiento «1.5» días sigue leyéndose como 15 (preexistente, fuera de alcance).
- `daysFromToday` está duplicado en dos specs E2E, declarado para no tocar `fixtures.ts`.
- Falta la prueba en un dispositivo Android. Las capturas del README no incluyen la sección (fuera de alcance según el design).

## Cambios requeridos

1. Añadir a los tests de archivos la comprobación de R30 sobre las claves: que subir y borrar invalidan `queryKeys.vehicles.documentAttachments('v1', 'd1')`; que los archivos de otro documento (`'d2'`) no se invalidan ni aparecen en «Archivos» de `d1`; y que la clave cuelga de `documents('v1')`. Deben fallar con las dos mutaciones del hallazgo 1. Para que no dependan de la propia función, al menos una aserción debe usar la clave literal o dos documentos distintos. Actualizar después la fila de R30 en `impl_vehicle-documents-web.md`.

---

# Segunda vuelta

**Veredicto:** APPROVED. El cambio requerido 1 está resuelto: R30 [x], C2 [x]. El resto de la vuelta 1 se mantiene, porque no ha cambiado nada más.

## Comprobado por mí

**Alcance.** Posteriores por mtime y ctime a mi primera revisión (fuera de `node_modules` y `.git`) solo hay tres ficheros: `document-attachments.test.tsx`, `impl_vehicle-documents-web.md` y `current.md`. Los sha256 previos que dejó el implementer en el scratchpad solo difieren en ese test. `HEAD` sigue en `9c8930e`.

**Cobertura del cambio requerido** (`apps/web/src/features/documents/document-attachments.test.tsx`):

- Subir y borrar invalidan la clave de `d1`, con claves escritas a mano: `:300`, `:322`.
- Los archivos de `d2` no se invalidan (`:300`, `:322`) ni aparecen en los de `d1` (`:343`).
- La clave cuelga de `documents('v1')`: `:356`.
- La fila de R30 de `impl_vehicle-documents-web.md` está actualizada.

**Mutaciones**, por separado, en una copia con sus propios `node_modules` (borrada después), ejecutando solo este fichero. Sin mutar, antes y después: 10 de 10.

| Mutación | Fallan | Causa |
|---|---|---|
| `attachmentsKey` usa `vehicles.attachments` | `:300`, `:322`, `:356` (3; pasan 7) | Clave invalidada con `maintenance` en vez de `documents`; 0 claves bajo `documents('v1')` en vez de 2 |
| `documentAttachments` sin `documentId` | los 4 nuevos (pasan 6) | Clave sin `d1`; no aparece «Cargando…»; 1 clave en vez de 2 |
| `documentAttachments` bajo otra rama (`document-files`) | `:300`, `:322`, `:356` | Las mismas aserciones de clave |
| Subir invalida `documents('v1')` | `:300` y `:143` | Dos claves invalidadas en vez de una |
| Borrar invalida `documents('v1')` | solo `:322` | Ídem; los tests de la vuelta 1 no lo detectaban |
| Subir / borrar no invalidan | `:300` y `:143` / `:322` y `:219` | La lista no se refresca |

Los fallos son los esperados, sin errores de importación ni de rutas simuladas.

**Aserciones que el implementer no había visto fallar.** En `:300` y `:322`, dejando en la copia solo una aserción de ese bloque cada vez. Todas fallan por sí solas:

- Datos de `D1_KEY`: con la primera mutación (`undefined`).
- Datos de `D2_KEY`: con la segunda (`undefined`) y con una que los vacía al subir o borrar.
- `isInvalidated` de `D2_KEY`: al invalidar `documents('v1')`.
- Número de GET de `d2`: al invalidar `documents('v1')` con `refetchType: 'all'` (2 en vez de 1).
- Literal de `documentAttachments('v1', 'd1')`: sin `documentId`.

También he visto fallar, quitando las anteriores, la ausencia del archivo y la del botón de borrar en `:343`, y la nueva petición de la lista en `:356`. No he visto fallar por separado la última de `:343` (tras responder `d1`) ni la comparación de `DOCUMENTS_KEY` en `:356`; tampoco el `arrayContaining`, al que precede el recuento.

**Estabilidad.** 20 de 20 repeticiones, 10 de 10 con `--sequence.shuffle` y 5 de 5 con la CPU saturada (dos procesos por núcleo).

**`pnpm harness --full`:** exit 0. shared 328, db 3, api 426, web 879 (119 ficheros), e2e vitest 6, mobile 31; lint y typecheck en verde. Los sha256 de los ficheros del repo son iguales antes y después.

## Tomado del informe o de la vuelta 1, sin repetir

- Que el test solo añade código y no toca aserciones anteriores: no hay copia previa del fichero con la que compararlo. Los seis tests de la vuelta 1 siguen ahí y los he releído; no he visto aserciones debilitadas.
- E2E, capturas, resto de trazabilidad y demás mutaciones: de la vuelta 1. No he vuelto a ejecutar `pnpm test:e2e`.

## Incidencia de esta revisión

En un primer intento enlacé los `node_modules` de la copia con los del repo y `pnpm exec` quiso ejecutar un `install`, que pnpm rechazó en las ejecuciones que miré (`ERR_PNPM_UNSAFE_MODULES_DIR`). Esa tanda (19 ejecuciones, todas exit 1 sin correr tests) está descartada, igual que otra posterior con la ruta de vitest equivocada; la tabla es de la tercera. Comprobado después: en los `node_modules` del repo solo han cambiado cachés de vitest (`.vite`, `.vite-temp`), no `.modules.yaml` ni paquetes; los ficheros del repo no cambiaron y el arnés posterior está en verde.

## Cambios requeridos

Ninguno. Los avisos de la vuelta 1 siguen vigentes para Gate 2.
