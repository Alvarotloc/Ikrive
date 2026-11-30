# Tasks — vehicle-documents-web

> Rutas relativas a `apps/web/src/` salvo `packages/` y `e2e/`.

## Adjuntos compartidos

- [x] T1 — `lib/query-keys.ts`: `documents(id)` y `documentAttachments(id, documentId)` (bajo `documents(id)`). Cubre: R29, R30.
- [x] T2 — Mover a `features/attachments/` `attachments.ts` (+ test), `attachment-picker.tsx`, `attachment-viewer.tsx` y `use-attachment-upload.ts`; crear `queries.ts` con `AttachmentParent`; pasar los textos neutros a `attachments.*` en `es`/`en` y actualizar sus usos, las cuatro claves de `attachments.test.ts` y la de `e2e/tests/maintenance.spec.ts`. Cubre: R16, R21, R30, R41.
- [x] T3 — Extraer `attachments-dialog.tsx` y `pending-files.tsx` (`usePendingFiles`, `PendingFiles`); `MaintenanceAttachmentsDialog` y `MaintenanceFormDialog` los usan con las mismas props. Cubre: R12, R15, R17, R21.
- [x] T4 — Comprobar que `features/maintenance/maintenance-attachments.test.tsx`, `maintenance-form.test.tsx` y los tests de facturas de `features/mobile/` pasan sin cambiar aserciones. Cubre: R21.

## Calendario

- [x] T5 — `documentCalendarEvent` y `lastValidDay` en `packages/shared/src/domain/calendar.ts`. Cubre: R31, R33.
- [x] T6 — Tests en `packages/shared/src/domain/calendar.test.ts` › `documentCalendarEvent`: `builds an all-day event on the expiry date` (incluye `.ics` con `VALUE=DATE` y fin exclusivo, 31-dic y `es`/`en`), `keeps the uid after renewing`, `omits the vehicle page without a base URL`, `returns null without an expiry date`. Cubre: R31, R33, R34.
- [x] T7 — `features/calendar/calendar-event-menu.tsx` y `use-event-context.ts`; `features/schedules/add-to-calendar.tsx` los usa; textos neutros a `calendar.*`. `add-to-calendar.test.tsx` y los tests del feed pasan sin cambios. Cubre: R32, R35, R41.

## Documentos

- [x] T8 — Textos de `documents` en `i18n/locales/{es,en}.json` y tests `defines a label for every document type` y `defines a label for every document status` en `i18n/locales.test.ts`. Cubre: R41.
- [x] T9 — `features/documents/queries.ts`: `documentsQuery`, `useCreateDocument`, `useUpdateDocument`, `useDeleteDocument` (invalidan `documents(id)`). Cubre: R1, R8, R10, R25, R27, R29.
- [x] T10 — `features/documents/form.ts`: `documentFormSchema`, `renewFormSchema`, `defaultsFrom`. Cubre: R7, R8, R9, R10, R24.
- [x] T11 — Tests `features/documents/form.test.ts`: `defaults to insurance and 30 days`, `turns a blank expiry date and notes into null`, `rejects a blank or long title`, `rejects blank, decimal, negative or too large warning days`, `requires a renewal date after the current one`. Cubre: R7, R8, R9, R10, R24.
- [x] T12 — `features/mobile/camera-restore.ts` y `camera-restore-handler.tsx`: destinos `document`, `document-draft` y `document-renewal`; `targetExists` comprueba el documento y, al renovar, que tenga fecha. Cubre: R18, R19.
- [x] T13 — `features/documents/document-form.tsx` (alta con archivos y cámara, edición, recuperación). Cubre: R7, R8, R9, R10, R11, R12, R13, R14, R17, R18, R20.
- [x] T14 — Tests `features/documents/document-form.test.tsx`: `opens with insurance, 30 days and empty fields`, `creates a document without expiry date` (cuerpo exacto), `shows field errors without calling the API`, `prefills the form and sends every field with PATCH when editing`, `shows the generic error and uploads nothing when saving fails`, `lets the user choose and remove files before saving`, `uploads the chosen files after creating the document` (orden de las peticiones), `adds a camera photo as a pending file`, `rejects files over the limit when choosing them`, `keeps the document and points to its files when an upload fails`, `disables save and ignores closing while uploading`. Cubre: R7, R8, R9, R10, R11, R12, R13, R14, R16, R17.
- [x] T15 — `features/documents/renew-form.tsx`. Cubre: R11, R13, R14, R17, R18, R20, R23, R24, R25, R26.
- [x] T16 — Tests `features/documents/renew-form.test.tsx`: `shows the current expiry date and an empty new one`, `rejects a blank, equal or earlier date without calling the API`, `sends only the new expiry date and keeps the previous files` (ningún `DELETE`), `uploads the new files after renewing`, `offers the camera`, `shows the generic error and uploads nothing when renewing fails`, `keeps the renewal and points to the files when an upload fails`, `disables save and ignores closing while uploading`. Cubre: R11, R13, R14, R17, R23, R24, R25, R26.
- [x] T17 — `features/documents/document-attachments.tsx`, `add-to-calendar.tsx` y `documents-section.tsx`; sección y `ensureQueryData(documentsQuery)` en `routes/_app/vehicles/$vehicleId/index.tsx`; `GET /vehicles/v1/documents` en `features/mobile/camera-restore-handler.test.tsx`. Cubre: R1, R2, R3, R4, R5, R6, R15, R22, R27, R28, R32, R34, R38, R39, R40.
- [x] T18 — Tests `features/documents/documents-section.test.tsx`: `lists the documents in the order received`, `shows the status that comes with each document` (los tres, con un `status` que no coincide con su fecha), `shows type, title and expiry line`, `shows an undated document as valid without calendar nor renewal`, `shows the empty message`, `hides only the add button for archived and sold vehicles`, `names every action after its document`, `deletes a document and warns about its files only after confirming`, `shows the generic error and keeps the document when deleting fails`, `refreshes the list and the status after creating, editing, renewing and deleting`. Cubre: R1, R2, R3, R4, R6, R22, R27, R28, R29, R34, R38.
- [x] T19 — Tests `features/documents/document-attachments.test.tsx`: `shows the loading, empty and error states`, `lists, opens and downloads the files`, `uploads several files one by one and refreshes the list`, `uploads a camera photo`, `reports files over the limit or of another type` (413 y 415), `deletes a file only after confirming and refreshes the list`. Cubre: R15, R16, R17, R30.
- [x] T20 — Tests `features/documents/add-to-calendar.test.tsx`: `web: offers Google, Outlook and .ics on the expiry date`, `downloads an .ics with the document uid`, `native: adds the event to the phone calendar`, `server mode: links the event to the server`, `local mode: the event has no vehicle page link`. Cubre: R32, R33.

## Integración

- [x] T21 — Tests en `features/mobile/camera-restore-handler.test.tsx`: `restores a photo into the files of its document`, `restores a document draft into the create form without saving it`, `restores a renewal with its date without saving it`, `warns that the other pending files of a document were lost` (alta y renovación), `warns when the document no longer exists or lost its expiry date`. Cubre: R18, R19, R20.
- [x] T22 — Test `shows the route error when the documents cannot be loaded` en `features/documents/documents-route.test.tsx` (`renderApp` sobre la ficha). Cubre: R5.
- [x] T23 — Test `opens the vehicle page from a document notification` (los dos tipos) en `features/notifications/notification-bell.test.tsx`. Cubre: R36.
- [x] T24 — Test `vehicle page adds, edits, renews and deletes a document with its file on the device` en `features/mobile/local-mode.test.tsx`: filas y ficheros en el teléfono, el archivo anterior sigue tras renovar, nada tras borrar y `fetchMock` sin llamadas. Cubre: R8, R10, R12, R25, R26, R27, R37.
- [x] T25 — E2E `e2e/tests/documents.spec.ts`: `creates, renews and deletes a document with its file` (estado «Caducado» → «Vigente», dos archivos tras renovar) y `fits a 375 px screen` (sin desbordamiento, con los tres estados y título largo; acciones bajo el texto). Añadir documentos a `e2e/tests/list-alignment.spec.ts`. Ejecutar `pnpm test:e2e`. Cubre: R2, R8, R12, R25, R26, R27, R39, R40.

## Cierre

- [x] T26 — Revisión visual con `pnpm dev`: sección, formulario, renovación y archivos en claro, oscuro y 375 px; rutas de las capturas en `progress/impl_vehicle-documents-web.md`. Cubre: R2, R15, R39, R40.
- [x] T27 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_vehicle-documents-web.md`. Cubre: R41.
