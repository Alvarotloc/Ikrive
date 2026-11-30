# Implementación — vehicle-documents-web

T1–T27 hechas. Sin commits. `git mv` ha dejado cinco renombrados en el índice.

## Archivos (`apps/web/src/` salvo indicación)

- `packages/shared/src/domain/calendar.ts` (+ test): `documentCalendarEvent`, `lastValidDay`, helper `vehiclePageUrl`.
- `lib/query-keys.ts`: `documents`, `documentAttachments`.
- `features/attachments/`: movidos `attachments.ts` (+ test), `attachment-picker.tsx`, `attachment-viewer.tsx`, `use-attachment-upload.ts`; extraídos `queries.ts`, `attachments-dialog.tsx`, `pending-files.tsx`.
- `features/maintenance/{maintenance-attachments,maintenance-form}.tsx`, `queries.ts`: usan lo anterior; mismas props.
- `features/calendar/{calendar-event-menu.tsx,use-event-context.ts}` y `features/schedules/add-to-calendar.tsx`.
- `features/documents/`: `queries.ts`, `form.ts`, `document-form.tsx`, `renew-form.tsx`, `document-attachments.tsx`, `add-to-calendar.tsx`, `documents-section.tsx` y siete ficheros de test.
- `features/mobile/`: `camera-restore.ts`, `camera-restore-handler.tsx` (+ test), `local-mode.test.tsx`.
- `features/notifications/notification-bell.test.tsx`, `i18n/locales/{es,en}.json`, `i18n/locales.test.ts`, `routes/_app/vehicles/$vehicleId/index.tsx`.
- `e2e/tests/`: `documents.spec.ts` (nuevo), `list-alignment.spec.ts`, `maintenance.spec.ts`.

## Aserciones existentes

Solo cambian las claves enumeradas en el design: cuatro en `attachments.test.ts` y una en `maintenance.spec.ts`. `maintenance-attachments.test.tsx`, `maintenance-form.test.tsx`, `add-to-calendar.test.tsx` (reglas) y los tests del feed no tienen diff. En `calendar.test.ts`, `camera-restore-handler.test.tsx`, `local-mode.test.tsx`, `notification-bell.test.tsx` y `locales.test.ts` solo se añade (tests, fixtures y `GET /vehicles/v1/documents`). `list-alignment.spec.ts` añade documentos a sus listas.

## Trazabilidad

Abreviaturas: DS = `features/documents/documents-section.test.tsx`, DF = `document-form.test.tsx`, RF = `renew-form.test.tsx`, DA = `document-attachments.test.tsx`, AC = `features/documents/add-to-calendar.test.tsx`, F = `features/documents/form.test.ts`, CR = `features/mobile/camera-restore-handler.test.tsx`, LM = `features/mobile/local-mode.test.tsx` › «vehicle page adds, edits, renews and deletes a document with its file on the device», E2E = `e2e/tests/documents.spec.ts`.

| R | Test |
|---|---|
| R1 | DS › lists the documents in the order received |
| R2 | DS › shows the status that comes with each document; E2E › creates, renews and deletes… |
| R3 | DS › shows type, title and expiry line; shows the status that comes with each document |
| R4 | DS › shows the empty message |
| R5 | `features/documents/documents-route.test.tsx` › shows the route error when the documents cannot be loaded |
| R6 | DS › hides only the add button for archived and sold vehicles |
| R7 | F › defaults to insurance and 30 days; DF › opens with insurance, 30 days and empty fields |
| R8 | F › turns a blank expiry date and notes into null; DF › creates a document without expiry date; LM; E2E |
| R9 | F › rejects a blank or long title, rejects blank, decimal, negative or too large warning days, rejects long notes; DF › shows field errors without calling the API |
| R10 | DF › prefills the form and sends every field with PATCH when editing; LM |
| R11 | DF › shows the generic error and uploads nothing when saving fails; RF › shows the generic error and uploads nothing when renewing fails |
| R12 | DF › lets the user choose and remove files before saving; uploads the chosen files after creating the document; LM; E2E |
| R13 | DF › keeps the document and points to its files when an upload fails; RF › keeps the renewal and points to the files when an upload fails |
| R14 | DF y RF › disables save and ignores closing while uploading |
| R15 | DA › todos |
| R16 | DA › reports files over the limit or of another type; DF › rejects files over the limit when choosing them; `attachments.test.ts` |
| R17 | DF › adds a camera photo as a pending file; RF › offers the camera; DA › uploads a camera photo |
| R18 | CR › restores a photo into the files of its document; restores a document draft into the create form without saving it; restores a renewal with its date without saving it |
| R19 | CR › warns when the document no longer exists or lost its expiry date (4 casos) |
| R20 | CR › warns that the other pending files of a document were lost (alta y renovación) |
| R21 | `maintenance-attachments.test.tsx`, `maintenance-form.test.tsx`, tests de facturas de CR y `local-mode.test.tsx`; `maintenance.spec.ts` |
| R22 | DS › shows an undated document as valid without calendar nor renewal; names every action after its document |
| R23 | RF › shows the current expiry date and an empty new one |
| R24 | F › requires a renewal date after the current one; RF › rejects a blank, equal or earlier date without calling the API |
| R25 | RF › sends only the new expiry date and keeps the previous files; uploads the new files after renewing |
| R26 | RF › sends only the new expiry date and keeps the previous files; LM; E2E |
| R27 | DS › deletes a document and warns about its files only after confirming; LM; E2E |
| R28 | DS › shows the generic error and keeps the document when deleting fails |
| R29 | DS › refreshes the list and the status after creating, editing, renewing and deleting |
| R30 | DA › uploads several files one by one and refreshes the list; deletes a file only after confirming and refreshes the list; «cache keys» (4): invalidates only the files of its document after uploading / after deleting, never shows the files of another document, not even while loading, keeps the files under the documents of the vehicle |
| R31 | `packages/shared/src/domain/calendar.test.ts` › documentCalendarEvent (4) |
| R32 | AC › web…, downloads an .ics with the document uid, native…, server mode… |
| R33 | AC › local mode: the event has no vehicle page link; `calendar.test.ts` › omits the vehicle page without a base URL |
| R34 | DS › shows an undated document as valid…; `calendar.test.ts` › returns null without an expiry date |
| R35 | `features/schedules/add-to-calendar.test.tsx`, `calendar.test.ts` y tests del feed, sin cambios |
| R36 | `notification-bell.test.tsx` › opens the vehicle page from a document notification (2) |
| R37 | LM |
| R38 | DS › names every action after its document |
| R39 | E2E › fits a 375 px screen |
| R40 | `list-alignment.spec.ts` › lines up the titles of each list of the vehicle page |
| R41 | `i18n/locales.test.ts` › es and en define the same keys; defines a label for every document type / status |

## Desviaciones y decisiones

- **`warnDays` no usa `parseInteger`** (el de las reglas): lee «1.5» como 15 y R9/T11 exigen rechazar decimales. `form.ts` tiene su propio parser estricto. No cambia las reglas de mantenimiento, donde «1.5» sigue aceptándose como 15 días (preexistente, fuera de alcance).
- **Tests añadidos** fuera de la lista de T11/T14/T22: `takes the values of the document when editing`, `rejects long notes`, `desktop: hides take photo`, `shows the section once the documents are loaded`.
- **Texto inglés de `lastValidDay`** (el spec solo da el español): «Last day the document is valid».
- **Casos con `it.each`**: T21 y T23 llevan un sufijo entre paréntesis tras el nombre pedido.
- **Comentarios** de los ficheros movidos: «invoice» pasa a «attachment»/«files».
- **`daysFromToday`** está duplicado en dos specs E2E para no tocar `fixtures.ts`, que no está en el design.
- **T26 no usó `pnpm dev` tal cual**: el puerto 3000 ya lo ocupaba otro servicio y el proxy de Vite apunta ahí, así que habría escrito en datos ajenos. Se arrancaron los mismos servidores de desarrollo (tsx y Vite, este con una config en el scratchpad que solo cambia puerto, proxy y caché) en 3190 y 5190 con un `DATA_DIR` temporal. La API, con `tsx` en vez de `tsx watch`.

## Verificación

`pnpm harness --full` (exit 0; recuento de la segunda vuelta, en la primera web daba 875):

```
[OK]    pnpm typecheck
packages/shared test:  Tests  328 passed (328)
packages/db test:      Tests  3 passed (3)
apps/api test:         Tests  426 passed (426)
apps/web test:         Test Files  119 passed (119) / Tests  879 passed (879)
e2e test (vitest):     Tests  6 passed (6)
apps/mobile test:      pass 31, fail 0
[OK]    pnpm test
[OK]    Arnés en verde.
```

Tras T7 y antes de empezar documentos: `pnpm test` en verde (web 811, api 426, shared 328, mobile 31).

`pnpm test:e2e` (exit 0): `10 passed (6.5s)`, con `documents.spec.ts` (2) y `list-alignment.spec.ts`. Después solo se ha tocado una aserción de `renew-form.test.tsx` y, en la segunda vuelta, `document-attachments.test.tsx`; los E2E no se han repetido.

Mutaciones: 10 cambios temporales, revertidos, sobre estado, cuerpo de la renovación, comparación de fechas, invalidaciones, cierre bloqueado, aviso de reintento, documento sin fecha, subida en serie y modo local. En los 10, `vitest run src/features/documents src/features/mobile` terminó con error.

Revisión visual (Chrome, claro, oscuro, 375 px claro y oscuro, e inglés): sección, formulario con errores, renovación, archivos y menú de calendario. Sin desbordamiento, títulos en la misma x y sin errores en consola en la pasada en inglés (la lista de errores de las otras cuatro no llegó a imprimirse: el script se cortó antes en la variante inglesa, por no fijar el idioma en los ajustes; corregido y repetida solo esa). Capturas en `/tmp/claude-1000/-home-alvaro-dev-personal-ikrive/89782136-be69-49b2-8d69-9f9b319a49da/scratchpad/visual/shots/`: `{light,dark,mobile,mobile-dark,en}-{section,form,renew,files,calendar}.png`. En `mobile*-section.png` la barra fija de la app tapa la cabecera de la tarjeta (efecto del scroll de la captura). Servidores detenidos; puertos 3190, 5190 y 3100 libres.

No se ha probado en un dispositivo Android: la cámara, la recuperación y el calendario nativo solo están cubiertos por tests con los plugins simulados.

## Segunda vuelta

Cambio requerido 1 de `review_vehicle-documents-web.md` (tests de R30). Los avisos no bloqueantes no se han tocado.

**Ficheros:** solo `apps/web/src/features/documents/document-attachments.test.tsx`, además de este informe y la bitácora de `progress/current.md`. Los sha256 de `apps/`, `packages/`, `e2e/` y `docker/` (sin `node_modules` ni `dist*`), antes de empezar y tras el arnés, solo difieren en ese fichero. Solo se añade: constantes y el bloque `describe('cache keys')`; ninguna aserción existente cambia.

**Tests** (4). Abren «Archivos» de `d2`, lo cierran y abren los de `d1` con el mismo `QueryClient`. Las claves están escritas a mano, no salen de `queryKeys`, y las invalidaciones se leen de los eventos de la caché:

1. `invalidates only the files of its document after uploading`: la única clave invalidada es la literal de `d1`; `d2` conserva sus datos, no queda invalidada y no se vuelve a pedir. También compara `documentAttachments('v1', 'd1')` con la literal.
2. `invalidates only the files of its document after deleting`: lo mismo al borrar (salvo esa última comparación).
3. `never shows the files of another document, not even while loading`: con la respuesta de `d1` retenida se ve «Cargando…» y ni el archivo de `d2` ni su botón de borrar; tampoco después.
4. `keeps the files under the documents of the vehicle`: invalidar `documents('v1')` (comparada con su literal) invalida los archivos de `d1` y `d2` y vuelve a pedir la lista abierta.

**Mutaciones**, por separado, en una copia del repo en el scratchpad (borrada después), ejecutando `document-attachments.test.tsx`. Sin mutar, antes y después: 10 de 10.

| Mutación | Resultado | Fallan | Sobrevive |
|---|---|---|---|
| `attachmentsKey` usa `queryKeys.vehicles.attachments` también para documentos | exit 1, 3 fallan y 7 pasan | 1, 2 y 4 | 3 (esa clave sigue separando por documento, así que no mezcla archivos) |
| `documentAttachments` sin `documentId` | exit 1, 4 fallan y 6 pasan | 1, 2, 3 y 4 | ninguno de los nuevos |

En las dos, los seis tests anteriores pasan, como señalaba el reviewer. En 1 y 2 la aserción que falla primero es la de la clave invalidada, así que las siguientes (datos de `d2`, peticiones) no se han visto fallar por sí solas.

Ningún test nuevo destapa fallos en producción.

**`pnpm harness --full`** (exit 0; líneas de resumen):

```
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e test:              Test Files  2 passed (2)     Tests  6 passed (6)
apps/mobile test:      pass 31, fail 0
packages/shared test:  Test Files  43 passed (43)   Tests  328 passed (328)
packages/db test:      Test Files  1 passed (1)     Tests  3 passed (3)
apps/web test:         Test Files  119 passed (119) Tests  879 passed (879)
apps/api test:         Test Files  41 passed (41)   Tests  426 passed (426)
[OK]    pnpm test
[OK]    Arnés en verde.
```

Web pasa de 875 a 879 (los 4 tests nuevos); el resto no cambia.
