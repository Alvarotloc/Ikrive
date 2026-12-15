# Exploración #121 — renovación de documentos con gasto

Informe del agente Explore (HEAD `e9f3657`). Rutas relativas a la raíz.

## 1. Renovación hoy
- `apps/web/src/features/documents/renew-form.tsx`: `RenewDocumentDialog` (:46) → `RenewForm` (:76). `RenewableDocument` (:25) = `Pick<VehicleDocument,'id'|'title'> & {expiryDate}`: **no incluye `type`** (la sección ya pasa el documento completo; solo cambia el Pick).
- Campos: nueva caducidad (:136-147), ficheros pendientes `PendingFiles` (:148), caducidad actual como texto (:135).
- Envío (:112-131): `useUpdateDocument(vehicleId).mutateAsync({documentId, changes:{expiryDate}})`; error → root `common.error` y no sube nada; éxito → toast `documents.renewed`, sube ficheros uno a uno (un fallo de subida solo da toast) y cierra. Precedente de «dos llamadas del cliente».
- Schema: `apps/web/src/features/documents/form.ts:36-45`, `renewFormSchema(current)`: `expiryDate` obligatoria y posterior a la actual (`documents.errors.renewalDate`).
- Apertura: `documents-section.tsx` (`isRenewable` :32, `openRenewal` :60, diálogo :131-141, restauración de cámara :71-89).
- Restauración de cámara: `apps/web/src/features/mobile/camera-restore.ts:41-48` (tipo) y :96-102 (zod); el destino `document-renewal` guarda `{vehicleId, documentId, expiryDate, pendingCount}`; `RestoredRenewal` en `renew-form.tsx:37`. Si los campos nuevos deben sobrevivir a que Android mate la app, hay que añadirlos aquí. Tests en `camera-restore-handler.test.tsx:366,407,535-547`.
- DataSource: `types.ts:113-121`; HTTP `http.ts:121-122` (PATCH); local `local/documents.ts:73-83`.
- API: ruta `apps/api/src/modules/documents/routes.ts:58-71`, `updateVehicleDocumentSchema` (`packages/shared/src/schemas/documents.ts:22-27`); servicio `service.ts:68-76`; repositorio `repository.ts:39-41` sin transacción. Dependencias del servicio sin repo de gastos (cableado `apps/api/src/app.ts:168-198`).
- «Renovar» = actualizar `expiryDate` de la misma fila; sin historial (`specs/vehicle-documents-web/design.md:68`, alternativas :92-94). La API rearma el aviso. `specs/vehicle-documents-web/requirements.md:87` exige enviar **solo** `expiryDate`: #121 lo cambia y hay que anotarlo. La renovación funciona también con vehículos vendidos/archivados (design :108).
- **Fecha de la renovación:** no se guarda ninguna. La única fecha es la nueva caducidad, siempre futura, y los gastos no admiten fechas futuras (API `expenses/service.ts:57`, local `local/expenses.ts:159`, form `max={todayIso()}`). El gasto debe ir con **hoy** (`todayIso()`, `apps/web/src/lib/format.ts:8`) o un campo de fecha editable que por defecto sea hoy.

## 2. Enums (`packages/shared/src/enums.ts`)
- `EXPENSE_CATEGORIES` (:49): `insurance, tax, tolls, parking, fines, other`.
- `DOCUMENT_TYPES` (:53): `insurance, registration, inspection, other`.
- Sin mapeo. Propuesta: insurance→insurance, registration→tax (o other), inspection→other, other→other. Podría vivir como función pura en `packages/shared/src/domain/documents.ts`.

## 3. Crear el gasto: una llamada o dos
- Web: `useCreateExpense` (`features/expenses/queries.ts:27-30`); schema del formulario `features/expenses/form.ts`; HTTP `POST /vehicles/:id/expenses` (`http.ts:113`); local `local/expenses.ts:175-192` con las mismas reglas.
- Precedentes atómicos (campos extra en un endpoint, una transacción): mantenimiento + lectura + plan (`apps/api/src/modules/maintenance/repository.ts:61-120`, local `local/maintenance.ts:130-205`), repostajes, alta de vehículo con primera lectura.
- Precedente de dos llamadas: crear/renovar documento y luego subir ficheros.
- `specs/recurring-expenses-api/design.md:143` ya anticipaba «#121 tendría que crear dos cosas desde un formulario».
- **(a) Dos llamadas:** PATCH del documento y luego `expenses.create` con `{date: hoy, category, cost, title?, recurrenceMonths?}`. Sin cambios en API, DataSource ni OpenAPI. Riesgo: documento renovado y gasto fallido → conservar la renovación, toast que remite a Gastos, cerrar. Validar el gasto en cliente antes del PATCH.
- **(b) Atómico:** ampliar el PATCH o `POST …/documents/:id/renew` con `{expiryDate, expense?}`; el servicio de documentos necesitaría el repo de gastos y la zona horaria, transacción en API y local, método nuevo en DataSource y OpenAPI.

## 4. Tests existentes
- `apps/web/src/features/documents/renew-form.test.tsx`: `mockApi`, `renderWithProviders`, `Harness`, helper `writes(fetchMock)`; «envía solo la nueva caducidad» (:130) sirve de base para «sin coste igual que hoy»; validación (:108), subidas (:142), cámara (~:159), error sin subida (~:174), fallo de subida (~:187), ocupado (~:211).
- `documents-section.test.tsx:142,236`; `features/documents/form.test.ts`; tests del formulario de gastos.
- Local: `local-data-source.test.ts:854` (renovación :907), :927; recurrencia :639. En dispositivo: `features/mobile/local-mode.test.tsx:608` (renovación ~:655-670) y :583.
- API: `apps/api/test/documents.test.ts:232`, `expenses.test.ts`, `recurring-expenses.test.ts`.
- Guardia: `apps/web/src/lib/data-source/no-direct-api.test.ts`.

## 5. Claves de React Query (`apps/web/src/lib/query-keys.ts`)
- `vehicles.documents(id)` (:44), invalidada por las mutaciones de documentos. `vehicles.expenses(id)` (:42). Las mutaciones de gastos invalidan todo `vehicles.detail(id)` (incluye estadísticas, :50-54). Renovar con coste debe invalidar `vehicles.detail(vehicleId)`.

## 6. i18n
- `apps/web/src/i18n/locales/{es,en}.json` (`expenses` :441, `documents` :522), paridad en `locales.test.ts`. Reutilizables: `expenses.fields.cost` (con `{{currency}}`), `expenses.categories.*`, `expenses.errors.future`. Claves nuevas bajo `documents.fields.*` o `documents.renewExpense.*`.

## 7. Importes
- Decimales, no céntimos (`packages/db/src/schema/expenses.ts:25`); `moneySchema` 0..1e9 (`packages/shared/src/schemas/common.ts:18-21`), gastos `.positive()`.
- Sin componente de moneda: `<Input inputMode="decimal" autoComplete="off">` + `z.string().transform(parseDecimal).pipe(shape.cost)`; `parseDecimal` en `features/vehicles/numbers.ts:22-30` (blanco → null = obligatorio). Para un coste **opcional**, blanco debe significar «sin gasto».
- Mostrar con `useFormat().money`.

## Otras notas
- Si el gasto es recurrente (p. ej. 12 meses desde hoy) y al año se renueva otra vez con coste, habría dos gastos ese año: la copia generada y el de la renovación. Decisión de diseño para el spec (avisar, o proponer recurrencia solo la primera vez).
- El título por defecto del gasto podría ser el del documento (`title` opcional, máx. 120 en ambos).
