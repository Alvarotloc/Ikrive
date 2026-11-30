# Design — vehicle-documents-web

## Idea

`features/documents/` copia el patrón de gastos sobre `dataSource().documents`. La UI de adjuntos de mantenimiento se extrae a `features/attachments/` y la usan los dos dominios. El menú de calendario se parte en uno genérico (recibe un `CalendarEvent`) y un envoltorio por dominio. Sin cambios en API, BD, migraciones, contrato HTTP ni `DataSource`: los endpoints y errores son los de `specs/vehicle-documents-api/design.md`.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `src/domain/calendar.ts` (+ test) | `documentCalendarEvent`; helper interno del enlace; `CALENDAR_EVENT_TEXTS.*.lastValidDay` |
| web | `src/lib/query-keys.ts` | `documents(id)`, `documentAttachments(id, documentId)` |
| web | `features/attachments/` (nuevo) | `attachments.ts` (+ test), `attachment-picker.tsx`, `attachment-viewer.tsx`, `use-attachment-upload.ts` **movidos** desde `maintenance/`; `queries.ts`, `attachments-dialog.tsx`, `pending-files.tsx` **extraídos** |
| web | `features/maintenance/{maintenance-attachments,maintenance-form}.tsx`, `queries.ts` | envoltorios finos; mismas exportaciones y props |
| web | `features/calendar/calendar-event-menu.tsx`, `use-event-context.ts` (nuevos) | menú genérico; `baseUrl` + `locale` |
| web | `features/schedules/add-to-calendar.tsx` | usa el menú; conserva su popover «sin fecha» |
| web | `features/documents/` (nuevo) | `queries.ts`, `form.ts`, `document-form.tsx`, `renew-form.tsx`, `document-attachments.tsx`, `add-to-calendar.tsx`, `documents-section.tsx` y tests |
| web | `features/mobile/camera-restore.ts`, `camera-restore-handler.tsx` | tres destinos nuevos |
| web | `routes/_app/vehicles/$vehicleId/index.tsx` | `ensureQueryData(documentsQuery)`; sección tras `SchedulesSection` (lo que vence, junto) |
| web | `i18n/locales/{es,en}.json`, `locales.test.ts` | ver i18n |
| e2e | `tests/documents.spec.ts` (nuevo), `list-alignment.spec.ts`, `maintenance.spec.ts` | flujo; alineación; clave i18n movida |

## Tipos y firmas

```ts
// packages/shared/src/domain/calendar.ts
export interface DocumentEventInput {
  document: Pick<VehicleDocument, 'id' | 'title' | 'expiryDate'>;
  vehicle: { id: string; name: string };
  baseUrl: string | null;
  locale: Locale;
}
export function documentCalendarEvent(input: DocumentEventInput): CalendarEvent | null; // null sin fecha

// features/attachments/queries.ts
export interface AttachmentParent { entityType: AttachmentEntityType; vehicleId: string; entityId: string }
export const attachmentsQuery = (parent: AttachmentParent) => queryOptions(…);
export function useUploadAttachment(entityType, vehicleId); // entityId en las variables: en el alta llega después
export function useDeleteAttachment(parent: AttachmentParent);
// maintenance → dataSource().attachments; document → dataSource().documentAttachments

// features/attachments/
useAttachmentUpload(entityType, vehicleId): { maxUploadMb; acceptFiles(files); uploadFiles(entityId, files) };
usePendingFiles(acceptFiles, restored?: { file: File; lost: boolean; lostMessage: string }): { pending; add; remove };
<PendingFiles … />          // lista con botón «Quitar»
<AttachmentsDialog parent title open onOpenChange restoredFile? restoreTarget />

// features/calendar/calendar-event-menu.tsx
<CalendarEventMenu event={CalendarEvent} label={string} />
useEventContext(): { baseUrl: string | null; locale: Locale };
// baseUrl = isLocalMode() ? null : (getServerUrl() ?? window.location.origin)   (#77, sin cambios)

// features/documents/form.ts
export const documentFormSchema;  // type, title, expiryDate ('' → null), warnDays (texto entero, '' → error), notes
export const renewFormSchema = (current: string) => z.object({ expiryDate /* obligatoria y > current */ });
export function defaultsFrom(document?): DocumentFormInput;

// features/mobile/camera-restore.ts: CaptureTarget +=
  | { kind: 'document'; vehicleId; documentId }
  | { kind: 'document-draft'; vehicleId; draft: DocumentFormInput; pendingCount }
  | { kind: 'document-renewal'; vehicleId; documentId; expiryDate: string; pendingCount }
```

`documentFormSchema` reutiliza `createVehicleDocumentSchema.shape` (con `unwrap()` de los defaults, como `schedules/form.ts`). Los destinos antiguos del fichero de captura siguen siendo válidos.

## Decisiones por punto

1. **Renovar frente a editar.** «Renovar» es un diálogo corto: solo el nuevo vencimiento, posterior al actual, y archivos nuevos. Hace `PATCH { expiryDate }` sobre el **mismo** documento: conserva título, plazo y notas, y la API rearma el aviso por la nueva fecha. Los archivos anteriores se conservan (historial) y se borran a mano desde «Archivos». «Editar» corrige cualquier campo, incluida la fecha hacia atrás o vaciarla; si cambia la fecha también se rearma, porque es regla de la API.
2. **Adjuntar al crear.** Como en mantenimiento: archivos pendientes en memoria, `POST` del documento, subida secuencial. Si falla crear, no se sube nada. Si falla alguna subida, el documento se queda, hay un aviso por archivo y otro que remite a «Archivos», y el diálogo se cierra (dejarlo abierto invitaría a crear un duplicado). Igual al renovar.
3. **Sin fecha.** `status` llega como `valid`: insignia «Vigente» y texto «Sin fecha de vencimiento». Sin «Añadir al calendario» ni «Renovar»; se le pone fecha editando.
4. **Calendario.** Todo el día en `expiryDate` (último día válido), fecha civil sin zona: `.ics` con `VALUE=DATE`, Google/Outlook con fin exclusivo, nativo con medianoche local (ya es así). UID estable por documento: `document-<id>@ikrive`; el `.ics` de una renovación lleva el mismo UID. Los documentos caducados también lo ofrecen. Renovar no cambia un evento ya añadido. Feed iCal fuera.
5. **Vendidos o archivados.** Solo se oculta el alta, como en gastos, reglas y mantenimientos.
6. **Notificaciones.** Siguen enlazando a `/vehicles/<id>`, sin ancla: igual que los mantenimientos, y la sección está en la ficha.
7. **Invalidación.** Los documentos no afectan al odómetro ni a estadísticas: basta `documents(id)`, que incluye sus archivos por prefijo. Subir o borrar un archivo invalida solo `documentAttachments`. No se invalidan las notificaciones: en servidor las crea el job y en local el sondeo de la campana.

## Impacto en UI

- **Sección:** `Card`, cabecera como gastos, `<ol>` con `badgeListClassName` y filas con `badgeListRowClassName`. Primera columna: insignia de estado sobre sello de tipo, apiladas (`sm:flex-col`). Segunda: título y línea de vencimiento. Tercera: iconos `size-9` Renovar (`RefreshCw`), calendario, archivos (`Paperclip`), editar y borrar. Por debajo de `sm` hay tres líneas: insignias, texto y acciones; cinco iconos junto a «Próximo a caducar» no caben a 375 px.
- **Formulario:** tipo (`Select`), título, vencimiento (`type="date"`, sin `max`) y días de aviso en dos columnas, notas y, solo en el alta, archivos. `max-h-[90dvh] overflow-y-auto`, como mantenimiento.
- **Carga y error:** la ruta precarga y usa su pantalla de error; la sección, `useSuspenseQuery`. «Archivos» tiene carga, vacío y error propios.
- **Accesibilidad:** `FormField` enlaza errores; los botones de icono llevan el título; el estado siempre va en texto, no solo en color; foco y Escape, los de Radix.
- **Modo oscuro:** solo variantes y tokens existentes.

## i18n

- `documents`: `title`, `add`, `edit`, `renew`, `empty`, `created/updated/renewed/deleted`, `editLabel`, `renewLabel`, `deleteLabel`, `calendarLabel`, `deleteTitle`, `deleteDescription`, `expiresOn`, `expiredOn`, `noExpiry`, `currentExpiry`, `fields.{type,title,expiryDate,warnDays,notes,newExpiryDate}`, `types.*`, `status.*`, `errors.renewalDate`, `attachments.{open,title,sectionTitle,empty,upload,add,uploadingFiles,fileInput,uploaded_one/other,retryHint,deleted,deleteDescription,lostFiles}`.
- Tipos: «Seguro» / «Insurance», «Permiso de circulación» / «Registration certificate», «ITV» / «Inspection», «Otro» / «Other». Estados en inglés: «Valid», «Expiring soon», «Expired».
- Los textos neutros de `maintenance.attachments` (`uploading`, `help`, `remove`, `view`, `openPdf*`, `download*`, `deleteLabel`, `deleteTitle`, `viewerError`, `close`, `errors.*`) pasan a `attachments.*`, y los de `schedules.calendar` salvo `label` y `noDate`, a `calendar.*`. **El texto no cambia**, solo la clave; los propios de «facturas» se quedan.

## Alternativas descartadas

- **Renovar = crear otro documento y archivar el anterior.** Guardaría el historial de fechas, pero el modelo de #89 no tiene vínculo ni estado «sustituido»: el viejo seguiría como caducado y avisando.
- **Renovar = abrir «Editar».** Menos código, pero no valida que la fecha avance ni permite adjuntar la póliza nueva en el mismo paso.
- **Reemplazar los archivos al renovar.** Borrado irreversible por un efecto secundario.
- **Proponer vencimiento + 1 año.** Falso para ITV de 2 años o seguros semestrales; una fecha errónea aceptada sin mirar desactiva el aviso.
- **Deshacer el alta si falla la subida, o subir antes de crear.** Lo primero pierde lo escrito por un fallo de red; lo segundo exige adjuntos huérfanos en la API.
- **Copiar la UI de adjuntos en `features/documents/`.** Unas 700 líneas duplicadas con cámara, visor y modo local.
- **Adjuntar también desde «Editar».** Mantenimiento no lo hace; «Archivos» está en la misma fila.
- **`CalendarEventMenu` que reciba regla o documento.** Acoplaría `calendar/` a los dos dominios; un `CalendarEvent` ya construido basta.
- **Botón de calendario deshabilitado con explicación si no hay fecha** (como las reglas). Allí falta un dato que llegará; un documento sin fecha no caduca y no hay nada que explicar.
- **Enlace de avisos `/vehicles/<id>#documents`.** Cambia el dominio y las pruebas de #89, no afecta a las notificaciones ya creadas y exige gestionar el scroll tras la carga en bell, toque nativo y canales.
- **Sin recuperación de cámara para documentos.** Android mataría la app y la foto se perdería sin aviso, justo lo que arregló #81.

## Decisiones a validar (Gate 1)

1. Renovar actualiza el mismo documento, exige fecha posterior a la actual y **conserva** los archivos anteriores; sin fecha propuesta.
2. Documento sin fecha: «Vigente» + «Sin fecha de vencimiento», sin calendario ni «Renovar».
3. En vendidos y archivados solo se oculta el alta; se puede renovar y editar aunque esos vehículos no avisen.
4. Las notificaciones abren la ficha, no la sección.
5. La sección va tras «Próximos mantenimientos» y las notas solo se ven al editar.
6. Recuperación de la cámara (#81) también en documentos: tres destinos nuevos.
7. Mover claves i18n neutras: obliga a cambiar cuatro aserciones de clave en `attachments.test.ts` y una clave en `maintenance.spec.ts`; ningún texto visible.

## Riesgos

- **Refactor de adjuntos y calendario:** `maintenance-attachments.test.tsx`, `maintenance-form.test.tsx`, `add-to-calendar.test.tsx`, `calendar.test.ts` y los tests de recuperación de facturas pasan sin cambiar aserciones (R21, R35).
- **Ficha con una petición más:** `camera-restore-handler.test.tsx` debe declarar `GET /vehicles/v1/documents`.
- **Reimportar el `.ics` tras renovar:** según el cliente actualiza el evento o lo ignora (no hay `SEQUENCE`); Google, Outlook y el calendario nativo crean otro.
- **Vigencia a medianoche:** el estado es el del último `GET`; se refresca al volver a entrar en la ficha o al modificar un documento, no al volver a la ventana (`refetchOnWindowFocus: false` en `main.tsx`).

## Fuera de alcance

- API, BD, esquemas, feed iCal, informe de venta y cambios en las notificaciones.
- Historial de vencimientos, filtros, resumen de documentos en el panel y límite de archivos.
- Regenerar las capturas del README.
