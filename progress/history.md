# Bitácora (append-only)

> Una entrada por feature cerrada. No se editan entradas anteriores; solo se añade al final.

---

## 2026-10-14 — Arnés SDD

- **Cambios:** `AGENTS.md`, `CHECKPOINTS.md`, `feature_list.json`, `docs/sdd.md`, `docs/verification.md`, `progress/`, agentes en `.claude/agents/`, hooks y skills en `.claude/`, `scripts/harness/`.
- **Backlog:** fases 1, 1b y 2 registradas como `done` (anteriores al arnés, sin spec). Fase 3 dividida en las features 4–8 (`pending`, `sdd: true`).
- **Resultado:** `pnpm harness` en verde.

## 2026-10-15 — #4 maintenance-records-api

- **Rama:** `feat/maintenance-records-api` (spec en `specs/maintenance-records-api/`, 18 R / 15 T).
- **Cambios:** helpers zod movidos a `shared/schemas/common.ts`; esquemas `shared/schemas/maintenance.ts`; tabla `maintenance_records` (migración `0002`, enlace `odometer_reading_id` con `set null`); módulo `api/modules/maintenance` con CRUD en `/api/vehicles/:id/maintenance`, sincronizado en transacción con una lectura de odómetro `source: 'maintenance'` (409 en conflicto, 400 en fecha futura, 404 en recursos ajenos).
- **Tests:** `apps/api/test/maintenance.test.ts` (11) y `shared/schemas/maintenance.test.ts` (3). `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_maintenance-records-api.md`). Avisos no bloqueantes: un PATCH revalida fecha/km actuales; test de borrado en cascada del vehículo pendiente para la feature 6.
- **Gate 2:** probado manualmente por el humano vía curl y aprobado.

## 2026-10-15 — #5 maintenance-attachments-api

- **Rama:** `feat/maintenance-attachments-api` (spec en `specs/maintenance-attachments-api/`, 20 R / 17 T).
- **Cambios:** enums `ATTACHMENT_MIME_TYPES`/`ATTACHMENT_ENTITY_TYPES` y `shared/schemas/attachments.ts`; tabla polimórfica `attachments` (migración `0003`); `lib/file-type.ts` (magic bytes de PDF, JPEG, PNG y WebP, sin dependencias nuevas), decodificación y miniatura WebP de 320 px en `lib/images.ts`, `UnsupportedMediaTypeError` (415); módulo `api/modules/attachments` con listado, subida, descarga, miniatura y borrado en `/api/vehicles/:id/maintenance/:recordId/attachments`; borrar un mantenimiento o un vehículo borra sus adjuntos (filas y ficheros).
- **Tests:** `apps/api/test/attachments.test.ts` (13) y `apps/api/test/file-type.test.ts` (2). `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_maintenance-attachments-api.md`). Avisos no bloqueantes: `request.file()` acepta cualquier nombre de campo; el fichero se bufferiza antes del 404 de propiedad; si una fila no tiene su fichero en disco, la descarga y la miniatura dan 500 en vez de 404 (revisar con el barrido de huérfanos de la fase 7).
- **Gate 2:** curls de prueba manual entregados al humano; merge aprobado.

## 2026-10-15 — #9 web-component-testing

- **Rama:** `feat/web-component-testing` (`sdd: false`, sin spec; guiada por los `acceptance`). Añadida a petición del humano para ir antes de #6.
- **Cambios:** devDependencies de Testing Library (`react`, `dom`, `user-event`, `jest-dom`) y `jsdom` en `apps/web`; `apps/web/vitest.config.ts` con proyectos `unit` (node, `*.test.ts`) y `dom` (jsdom, `*.test.tsx`); helper `apps/web/src/test/render.tsx` (`renderWithProviders`, `mockApi`) y `setup.ts`; `allowImportingTsExtensions` en `apps/web/tsconfig.json`; el script `test` de la web ya no usa `--passWithNoTests`. Docs en `CONTRIBUTING.md` y `docs/verification.md`.
- **Tests:** `odometer-form.test.tsx` (409 → error en el campo) y `form-field.test.tsx` (`role="alert"`). Web 18 tests. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_web-component-testing.md`), con re-revisión tras Gate 2. Avisos no bloqueantes: el test de `OdometerForm` localiza la petición por URL en texto; `packages/shared` sigue con `--passWithNoTests`.
- **Gate 2:** el humano pidió quitar `--passWithNoTests` y aprobó el merge.

## 2026-10-15 — #6 maintenance-timeline-web

- **Rama:** `feat/maintenance-timeline-web` (spec en `specs/maintenance-timeline-web/`, 22 R / 14 T). El spec se revisó antes de Gate 1 para usar tests de componente tras #9.
- **Cambios:** `apps/web/src/features/maintenance/` con lógica pura (`timeline.ts`: orden, filtro, grupos por año; `form.ts`: esquema, payload y mapeo de errores), `queries.ts` (consulta y mutaciones que invalidan `vehicles.all`), `MaintenanceSection` (timeline, chips de categoría, borrado con `AlertDialog`, alta solo con vehículo activo) y `MaintenanceFormDialog` (alta y edición, 409 en el campo km). Namespace `maintenance.*` en es/en; la ficha precarga y monta la sección.
- **Tests:** 13 unitarios, 2 de locales y 17 de componente (`maintenance-form.test.tsx`, `maintenance-timeline.test.tsx`). Web 50 tests. Capturas claro/oscuro/375 px. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_maintenance-timeline-web.md`). Avisos no bloqueantes: los mensajes de validación de zod salen en inglés en todos los formularios (hueco transversal, candidato a feature propia).
- **Incidencia:** el primer intento de capturas usó el `pnpm dev` del humano (:5174 → API :3000) y sembró datos en su BD de desarrollo; se borró el vehículo de prueba, queda la cuenta `demo@ikrive.test`.
- **Gate 2:** probado manualmente por el humano (alta, edición, borrado y actualización de km) y aprobado.

## 2026-10-15 — #10 localize-zod-messages

- **Rama:** `feat/localize-zod-messages` (`sdd: false`, sin spec; guiada por los `acceptance`). Añadida a petición del humano para ir antes de #7, a partir del aviso 1 de la revisión de #6.
- **Cambios:** `apps/web/src/i18n/zod.ts` registra un `customError` global (`z.config`) que traduce cada issue de zod con claves `validation.*` de es/en (sin los locales de zod, demasiado técnicos; fallback `validation.invalid`, nunca el inglés por defecto). Se activa una vez desde `i18n/index.ts` y lee el idioma activo en cada validación, así que cubre todos los formularios y los esquemas de `@ikrive/shared` sin tocarlos.
- **Tests:** `i18n/zod.test.ts` (mapa de issues, cambio de idioma, esquemas compartidos), test de componente en `odometer-form.test.tsx` (es → `changeLanguage('en')` → en) y textos exactos en `maintenance-form.test.tsx`. Web 67 tests. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_localize-zod-messages.md`). Avisos no bloqueantes: fecha de compra inválida da el mensaje genérico (`invalid_union`); moneda vacía da «exactamente 3 caracteres»; un error ya visible no cambia de idioma hasta revalidar.
- **Gate 2:** el humano detectó que el idioma elegido en Ajustes no se mantiene al recargar (fallo previo: `i18n/index.ts` solo usa `navigator.language`); se abre como feature aparte. Merge aprobado.

## 2026-10-19 — #11 persist-user-locale

- **Rama:** `feat/persist-user-locale` (`sdd: false`, sin spec; guiada por los `acceptance`). Abierta por el humano en Gate 2 de #10: el idioma elegido en Ajustes se perdía al recargar.
- **Cambios:** `apps/web/src/i18n/locale.ts` (`pickInitialLocale`: localStorage válido → navegador → `es`; `getStoredLocale`/`storeLocale` con try/catch, clave `ikrive.locale`); `i18n/index.ts` arranca con ese idioma y guarda cada `languageChanged`; hook `features/settings/use-user-locale.ts` en el layout `_app` aplica `settings.locale` cuando llegan o cambian los ajustes; Ajustes ya no llama a `changeLanguage` y el toast usa `getFixedT(saved.locale)`.
- **Tests:** `i18n/locale.test.ts` (elección del idioma inicial) y `use-user-locale.test.tsx` (navegador en es + ajustes en en → inglés). Web 75 tests. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_persist-user-locale.md`). Avisos no bloqueantes: en la primera carga sin valor guardado se ve un instante el idioma del navegador; el try/catch del almacenamiento no tiene test propio; `test/setup.ts` escribe `ikrive.locale` en el localStorage de jsdom.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-19 — #7 maintenance-attachments-web

- **Rama:** `feat/maintenance-attachments-web` (SDD, spec en `specs/maintenance-attachments-web/`). En Gate 1 el humano pidió una revisión del spec: adjuntar facturas en el alta, que la web conozca el límite en MB y confirmar la subida en serie. La previsualización sin descargar pasa a la feature #12 `attachment-preview`.
- **Cambios:** `GET /api/config` (con sesión) devuelve `{ maxUploadMb }` (`clientConfigSchema` en shared). En la web, `MaintenanceAttachmentsDialog` se abre con el clip de cada fila de la timeline: miniatura o icono PDF que enlaza al original, subida múltiple en serie, borrado con confirmación y toasts por fichero para 415, 413 y el resto. `AttachmentPicker` y `useAttachmentUpload` se comparten con el formulario de alta: allí se eligen facturas que se suben tras crear el mantenimiento; si alguna falla, el mantenimiento se queda y se avisa para reintentar. Los ficheros que superan el límite se descartan en cliente. En móvil, los iconos de la fila pasan a la línea del badge.
- **Tests:** API 42 (2 nuevos de `/api/config`), web 104 (unitarios de `attachments.ts` y tests de componente del diálogo, el alta y la timeline), shared 11. 16 capturas en claro, oscuro y 375 px, sin desbordamiento. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_maintenance-attachments-web.md`). Avisos no bloqueantes: los toasts de error por fichero salen al terminar la tanda; el diálogo de facturas se puede cerrar con una subida en curso; miniatura o icono se decide por `thumbnailUrl`; `AttachmentPicker` tiene una prop `context` no prevista en el diseño.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-19 — #8 vehicle-maintenance-spending

- **Rama:** `feat/vehicle-maintenance-spending` (SDD, spec en `specs/vehicle-maintenance-spending/`, 8 R / 13 T). Spec aprobado sin cambios en Gate 1.
- **Cambios:** `maintenanceSpendingSchema` en shared; `GET /api/vehicles/:id/maintenance/spending` devuelve `{ total }` (suma con `total()` de SQLite, ignora costes nulos, redondeo a 2 decimales, 404 a vehículos ajenos). En la web, `MaintenanceSpendingMetric` es la cuarta métrica del expediente de la ficha (rejilla `sm:grid-cols-2 xl:grid-cols-4`), con la moneda del usuario; el 0 se muestra como importe. Se refresca por la invalidación existente de `vehicles.all`. Sin cambios de BD.
- **Tests:** API 45 (3 nuevos: suma, cero, autorización), web 107 (3 de componente nuevos + invalidación en `maintenance-form.test.tsx`), shared 11. Capturas en claro, oscuro, 375 px, 1024 px y escritorio, sin desbordamiento. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_vehicle-maintenance-spending.md`). Avisos no bloqueantes: la etiqueta «GASTO EN MANTENIMIENTO» ocupa dos líneas a 1024 px y escritorio; la prioridad de `/maintenance/spending` sobre `/:recordId` se comprueba de forma implícita; las capturas quedaron en el scratchpad efímero.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-20 — #12 attachment-preview

- **Rama:** `feat/attachment-preview` (SDD, spec en `specs/attachment-preview/`, 17 R / 11 T). Spec aprobado sin cambios en Gate 1, incluida la CSP del PDF sin `sandbox`.
- **Cambios:** `attachmentFileQuerySchema` en shared. `GET …/attachments/:attachmentId?inline=1` sirve el adjunto con `Content-Disposition: inline`; sin query o con `inline=0` sigue descargando, y cualquier otro valor da 400. `userContentPolicy` fija una CSP por tipo que sustituye a la de helmet: las imágenes llevan `sandbox`; los PDF no lo llevan y tienen `object-src 'self'` para que Chrome muestre su visor. `nosniff` va explícito en la ruta. CSP y `nosniff` se aplican también a la descarga. En la web, `AttachmentViewer` abre las imágenes en un `Dialog` anidado; los PDF se abren en una pestaña nueva (`noopener noreferrer`) y cada tarjeta y el visor tienen un botón «Descargar». Sin cambios de BD.
- **Tests:** API 50, web 112, shared 11. Verificado en Chrome 151 y Firefox 156 (headless): el PDF y las imágenes se ven con las CSP finales. Capturas en claro, oscuro y 375 px, sin desbordamiento. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_attachment-preview.md`). Avisos no bloqueantes: el PDF sin `sandbox` es la capa más débil (moverlo a un segundo origen si algún día existe); el foco se devuelve a mano al cerrar el visor; con `inline` inválido y sin sesión se responde 400 antes que 401; el nombre de un test de la lista quedó desfasado.
- **Gate 2:** merge aprobado por el humano. Cierra la fase 3.

## 2026-10-21 — #13 maintenance-schedules-api

- **Rama:** `feat/maintenance-schedules-api` (SDD, spec en `specs/maintenance-schedules-api/`, 28 R / 19 T, con 2 exploraciones previas). Spec aprobado sin cambios en Gate 1. El humano no descarta avisar en el futuro también por la fecha estimada (anotado en `docs/PLAN.md`).
- **Cambios:** tabla `maintenance_schedules` (intervalo en meses y/o distancia, `warn_days` + `warn_distance`, último realizado) y `maintenance_records.schedule_id` (FK `ON DELETE set null`), migración `0004`. CRUD en `/api/vehicles/:id/schedules` (404 a vehículos ajenos). `nextDueDate`, `nextDueOdometer`, `nextDueDateEstimated` y `status` (`ok|due_soon|overdue`) se calculan al leer con `computeScheduleDue` en shared; la fecha estimada usa la media de los últimos 90 días (mín. 30 días de lecturas) y no afecta al estado. Vincular un mantenimiento avanza el último realizado si su fecha es ≥ la actual; `scheduleId` de otro vehículo → 400.
- **Tests:** shared 26, API 62, web 112 (fixtures de la web con `scheduleId: null`). `pnpm harness --full` en verde.
- **Revisión:** CHANGES_REQUESTED en la vuelta 1: drizzle-kit omitió `ON DELETE set null` en el `ADD COLUMN`. Con autorización expresa del humano, el implementer retocó a mano esa línea del SQL (con comentario) y se quitó el workaround del repositorio. APPROVED en la vuelta 2 (`progress/review_maintenance-schedules-api.md`). Avisos no bloqueantes: un test compara con «hoy» y podría fallar justo al cambiar de día; editar un mantenimiento vinculado reescribe (idempotente) el último realizado.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-21 — #14 maintenance-schedules-web

- **Rama:** `feat/maintenance-schedules-web` (SDD, spec en `specs/maintenance-schedules-web/`, 21 R / 14 T). Spec aprobado sin cambios en Gate 1.
- **Cambios:** solo `apps/web`. Sección «Próximos mantenimientos» en la ficha del vehículo (`features/schedules/`): reglas ordenadas por estado → fecha → km → título (`sortSchedules`), intervalo, próximo vencimiento con marca «estimada» o texto sin datos, y Badge al día / próximo / vencido (variantes nuevas `warning` con token `--warning` y `danger`). Alta (solo vehículos activos), edición y borrado con confirmación; formulario con `scheduleFormSchema(unit)` derivado de `createMaintenanceScheduleSchema`. Selector «Regla» en el formulario de mantenimiento (oculto sin reglas); guardar recarga la sección. Textos en es/en.
- **Desviaciones aceptadas:** `toUpdateBody` omite `lastDoneDate` vacío (la API no acepta `null`); `z.preprocess` para los números; prefijo «Vence: …».
- **Tests:** web 144, API 62, shared 26. Capturas en claro, oscuro y 375 px sin desbordamiento. `pnpm harness --full` en verde.
- **Revisión:** CHANGES_REQUESTED en la vuelta 1 (faltaba test de recarga tras crear una regla, R12); APPROVED en la vuelta 2 (`progress/review_maintenance-schedules-web.md`). Avisos no bloqueantes: con título vacío y sin intervalos el error de intervalo aparece en un segundo paso (Zod 4); borrar una regla con el formulario de mantenimiento abierto da un 400 que se muestra como «fecha futura».
- **Gate 2:** merge aprobado por el humano.

## 2026-10-21 — #20 locale-independent-unit-tests

- **Rama:** `feat/locale-independent-unit-tests` (`sdd: false`, sin spec). Detectada por el humano en el primer run de GitHub Actions.
- **Causa:** el proyecto vitest `unit` de la web no tenía setup; i18n arrancaba con `navigator.language`, que en Node sale del idioma del sistema. En CI (en-US) fallaban `src/i18n/zod.test.ts` (primer caso) y `src/features/schedules/form.test.ts`.
- **Cambios:** `apps/web/src/test/setup-unit.ts` fija `es` y se carga como `setupFiles` del proyecto `unit`. Nota en CONTRIBUTING.md › Tests. Sin cambios en el código de la app.
- **Tests:** web 144 en verde con `LANG=en_US.UTF-8` y con `es_ES.UTF-8`. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_locale-independent-unit-tests.md`), sin hallazgos.
- **Gate 2:** merge aprobado por el humano. Primera feature cerrada con PR en GitHub en vez de merge local.

## 2026-10-22 — #15 in-app-notifications

- **Rama:** `feat/in-app-notifications` (SDD, spec en `specs/in-app-notifications/`, 34 R / 31 T, con 3 exploraciones previas).
- **Gate 1:** el humano pidió 3 cambios:
  - Hora de los recordatorios configurable en Ajustes (`reminderHour`, por defecto 8), con el job ejecutándose cada hora. Se cambió el criterio de aceptación «una vez al día» por «cada hora».
  - Notificaciones borradas en cascada con su vehículo (`vehicle_id`).
  - El job solo lee los últimos 91 días de km más la última lectura.
  
  Además se anotó en `docs/PLAN.md` › «Decisiones aplazadas» la idea de una versión hospedada (SaaS con Postgres en AWS) y cómo mantener el código portable.
- **Cambios:**
  - Tabla `notifications` (`dedupe_key` único, `vehicle_id` con borrado en cascada) y `user_settings.reminder_hour`, migración `0005`.
  - `GET /api/notifications` paginado con offset/limit y `{ items, total, unreadCount }`, `PATCH /api/notifications/:id/read` (200) y `POST /api/notifications/read-all` (204). Lo ajeno responde 404.
  - `apps/api/src/jobs/reminders.job.ts`: `runReminders({ db, now })` invocable aparte y croner con `0 * * * *` arrancado en `server.ts`, desactivable con `REMINDERS_ENABLED`. Deduplica por estado y periodo.
  - Web: campana en la cabecera con contador «9+», popover, sondeo cada 60 s y marcar como leída al navegar. Desplegable «Hora de los recordatorios» en Ajustes. Textos en es/en.
  - Nueva dependencia `croner`.
- **Tests:** shared 29, API 91, web 152. Capturas en claro, oscuro y 375 px. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_in-app-notifications.md`). Avisos no bloqueantes:
  - Desempate por `id` en vez de `rowid`.
  - Deuda de portabilidad previa (`sql\`rowid\`` en `schedules/repository.ts`, import de `sqlite-core`).
  - Cabecera móvil compactada para que quepa la campana.
  - El rate limit global cuenta también los estáticos de la SPA (problema previo, posible feature aparte).
- **Gate 2:** merge aprobado por el humano.

## 2026-10-23 — #21 rate-limit-api-only

- **Rama:** `feat/rate-limit-api-only` (`sdd: false`, sin spec). Detectada por el implementer en #15; prioritaria sobre #16.
- **Causa:** el `@fastify/rate-limit` global (300 req/min por IP) contaba también las rutas de `@fastify/static` de la SPA, así que unas pocas recargas agotaban el límite.
- **Cambios:** `apps/api/src/app.ts` registra el rate limit con `allowList: (request) => !isApiRequest(request.url)`; el helper `isApiRequest` se reutiliza en el not-found handler. Better Auth sin cambios.
- **Tests:** `apps/api/test/rate-limit.test.ts` (estáticos y fallback sin límite; `/api` responde 429 en la petición 301). API 93, web 152. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_rate-limit-api-only.md`). Avisos no bloqueantes: `startsWith('/api/')` distingue mayúsculas (sin hueco real, el router también) y el test hace ~1.280 `inject`.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-23 — #16 notification-channels

- **Rama:** `feat/notification-channels` (SDD, spec en `specs/notification-channels/`, 39 R / 26 T, con 2 exploraciones previas en `progress/explore_notification-channels_{backend,web}.md`).
- **Gate 1:** aprobado sin cambios al spec. El humano aceptó el riesgo de SSRF (proyecto solo autoalojado) y descartó por ahora la versión hospedada (SaaS): se quitó «Decisiones aplazadas» de `docs/PLAN.md` (commit `docs(plan)` en la rama).
- **Cambios:**
  - Tabla `notification_channels` (config JSON, `enabled`, `last_error`), migración `0006`. Esquemas zod discriminados por tipo en `packages/shared`.
  - `GET|POST /api/notification-channels`, `PATCH|DELETE /:id` y `POST /:id/test` (200 `{ ok, error }`). El token nunca se devuelve (`hasToken`); lo ajeno responde 404.
  - `modules/notification-channels/`: `channels.ts` (ntfy, Gotify, Apprise con clave, webhook; timeout de 10 s, error `HTTP <status>`), `messages.ts` (es/en) y `dispatcher.ts` reutilizable por #17.
  - `runReminders` pasa a async y envía solo las notificaciones nuevas por los canales activos del dueño; un fallo guarda `last_error` sin afectar al resto.
  - Web: sección «Canales de notificación» en Ajustes (añadir, editar, activar, borrar, probar), textos en es/en.
- **Gate 2:** el humano pidió 2 cambios: R38 (rechazar URLs con `usuario:contraseña@`, que el `fetch` de Node no admite) y R39 (test de canal nuevo visible en la lista).
- **Tests:** shared 35, API 121, web 170. Capturas en claro, oscuro y 375 px. `pnpm harness --full` en verde.
- **Revisión:** APPROVED dos veces (`progress/review_notification-channels.md`). Avisos no bloqueantes:
  - Sin test del borrado en cascada de canales al borrar un usuario (está en el SQL).
  - Un fallo de BD al consultar canales hace fallar el job después de guardar las in-app (lo registra croner); se deja así.
  - Envíos secuenciales por canal: con un canal caído, una ejecución puede tardar N × 10 s.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-26 — #17 odometer-nudge

- **Rama:** `feat/odometer-nudge` (SDD, spec en `specs/odometer-nudge/`, 19 R / 19 T).
- **Gate 1:** aprobado sin cambios. El humano confirmó que recrear tablas en migraciones no es problema (desarrollo, sin usuarios reales).
- **Cambios:**
  - `odometerReminderWeekday` admite `null` («No avisar»); migración `0007` recrea `user_settings` copiando sus 8 columnas. Nuevo tipo de notificación `odometer_nudge`.
  - `jobs/odometer-nudge.job.ts`: cada hora en punto, el día de recordatorio del usuario y a partir de su `reminderHour` (en su zona horaria), una notificación con los vehículos activos con ≥ 7 días sin lectura (sin lecturas: desde el alta), enlace a `/odometer`. Dedupe por usuario y semana ISO; enviada por los canales activos. Mismo `REMINDERS_ENABLED`.
  - Web: opción «No avisar» en Ajustes y etiqueta del tipo en la campana y en los canales (es/en).
- **Gate 2:** el humano preguntó por una hora `hh:mm` y la descartó; pidió un icono de información junto a la hora de los recordatorios (R18). Se añadió también junto al día de km (R19). `InfoPopover` sobre `Popover` (funciona al tocar en móvil) y prop `labelAction` en `FormField`.
- **Tests:** shared 35, API 142, web 175. Capturas en claro, oscuro y móvil. `pnpm harness --full` en verde.
- **Revisión:** APPROVED dos veces (`progress/review_odometer-nudge.md`). Avisos no bloqueantes:
  - Ningún test de componente comprueba que Ajustes muestra «No avisar» con un ajuste `null` cargado.
  - `db/schema/settings.ts` usa `default(0)` literal (comentado) en vez de `DEFAULT_USER_SETTINGS`.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-26 — #18 admin-run-jobs

- **Rama:** `feat/admin-run-jobs` (SDD, spec en `specs/admin-run-jobs/`, 11 R / 15 T).
- **Gate 1:** aprobado sin cambios.
- **Cambios:**
  - `POST /api/admin/jobs/:name/run` (`reminders` | `odometer-nudge`) devuelve `{ job, evaluated, created, failed }`. Decorador `requireAdmin`: 401/403 antes del 404 de job desconocido. Ignora `REMINDERS_ENABLED`.
  - `dispatch` devuelve `{ sent, failed }` (`failed` = mensajes canal × notificación); los jobs lo propagan.
  - `jobs/registry.ts` (única lista de jobs), `jobs/cli.ts` + `src/job.ts` (aplica migraciones, JSON por stdout, 1 si el nombre es inválido). Segunda entrada en tsup → `dist/job.js` en la imagen Docker.
  - README: sección «Lanzar los jobs a mano».
- **Tests:** API 153, web 175. Verificación Docker real (`docker exec … node dist/job.js reminders` → JSON, 0; `foo` → 1). `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_admin-run-jobs.md`). Avisos no bloqueantes:
  - `runs the odometer-nudge job` podría fallar si cruza la medianoche UTC durante el test.
  - `job-cli.test.ts` no borra sus carpetas temporales `ikrive-cli-*`.
  - Si falla el guardado de `last_error`, esos mensajes no cuentan ni en `sent` ni en `failed`.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-28 — #19 maintenance-calendar

- **Rama:** `feat/maintenance-calendar` (SDD, spec en `specs/maintenance-calendar/`, 31 R / 26 T).
- **Gate 1:** aprobado. El humano pidió aclarar la decisión 1 y aceptó que los textos del evento vivan en `packages/shared` (`CALENDAR_EVENT_TEXTS`, es/en), no en `es.json`/`en.json`, porque la API genera el feed sin i18next (mismo patrón que `notification-channels/messages.ts`).
- **Cambios:**
  - shared: `domain/calendar.ts` con `scheduleCalendarEvent`, `googleCalendarUrl`, `outlookCalendarUrl` y `toICalendar` (RFC 5545: CRLF, escapado, plegado a 75 octetos UTF-8, eventos de día completo, UID `schedule-<id>@ikrive`). Sin `URL`/`TextEncoder` (shared no tiene tipos DOM/Node).
  - api: tabla `calendar_feeds` (`0008_calendar_feeds.sql`), token selector + verificador con `sha256` y `timingSafeEqual` (`lib/tokens.ts`). Gestión en `/api/settings/calendar-feed` (GET/POST activar=regenerar/DELETE) y feed público `GET /api/calendar/<token>.ics` con las reglas con fecha de los vehículos activos del dueño, en su idioma, unidad y zona horaria; 404 uniforme. `lib/logging.ts` oculta el token en los logs.
  - web: `DropdownMenu`, «Añadir al calendario» por regla (Google, Outlook, `.ics`; desactivado con explicación sin fecha) y sección «Calendario» en Ajustes (activar, copiar, regenerar, desactivar).
- **Gate 2:** el humano pidió cerrar tres avisos del reviewer: ocultar el token en los logs, test de zona horaria del feed y escapar cualquier salto de línea en el `.ics`. Tras la re-revisión se cerraron también las rutas no canónicas en la redacción (barras dobles, mayúsculas, codificadas, rachas de 32+ hex) y los caracteres de control en el `.ics` (T22–T26).
- **Tests:** shared 51, API 176, web 183. Capturas en claro, oscuro y móvil. `pnpm harness --full` en verde.
- **Revisión:** APPROVED tres veces (`progress/review_maintenance-calendar.md`). Avisos no bloqueantes que quedan:
  - Un proxy inverso delante de Ikrive registra la URL del feed con el token en sus propios logs (fuera del alcance de la app).
  - Idea a futuro: que los formularios rechacen caracteres de control en títulos y nombres (el `.ics` ya los limpia).
- **Gate 2:** merge aprobado por el humano. Cierra la fase 4.

## 2026-10-29 — #22 fuel-logs-api

- **Rama:** `feat/fuel-logs-api` (SDD, spec en `specs/fuel-logs-api/`, 26 R / 16 T). Primera feature de la fase 5, que se dividió en #22–#25 (repostajes API y web, estadísticas API y web).
- **Gate 1:** aprobado sin cambios. Los repostajes no llevan adjuntos en esta fase; se valorará más adelante.
- **Cambios:**
  - shared: `FUEL_QUANTITY_UNITS` (`l`, `gal`, `kwh`), `fuelQuantityUnit()` (`electric` → kWh; el resto, incluido `plugin_hybrid`, → `volumeUnit` del usuario) y `resolveFuelPrices()` (el precio que falta: total a 2 decimales, precio por unidad a 3; si llegan los dos, se guardan tal cual). Schemas `fuel-logs`.
  - api: tabla `fuel_logs` (`0009_fuel_logs.sql`) y CRUD en `/api/vehicles/:id/fuel-logs`. Cada repostaje tiene una lectura de odómetro `source: 'fuel'` que se crea, edita y borra en la misma transacción. Los km son obligatorios; 409 si van hacia atrás, 400 si la fecha es futura y 404 para recursos ajenos. La unidad no se guarda: se deriva del vehículo.
- **Tests:** shared 60, API 190, web 183. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_fuel-logs-api.md`). Avisos no bloqueantes:
  - Con entradas extremas el precio calculado puede redondearse a 0. Se ha añadido a #24 un criterio para que las estadísticas no dividan entre 0.
  - Un PATCH vacío responde 200 y solo actualiza `updatedAt`, igual que el resto de módulos (aceptado por el humano).
  - Si cambia el `fuelType` del vehículo, los repostajes antiguos se muestran con la otra unidad (aceptado por el humano).
- **Gate 2:** merge aprobado por el humano.

## 2026-10-29 — #23 fuel-logs-web

- **Rama:** `feat/fuel-logs-web` (SDD, spec en `specs/fuel-logs-web/`, 28 R / 17 T). Solo `apps/web`.
- **Gate 1:** aprobado con dos cambios:
  - Un único `.` o `,` en cantidad, total y precio por unidad es siempre decimal; los separadores de miles no se aceptan. La cantidad admite 3 decimales (surtidores con 3), el total 2 y el precio por unidad 3. Las entradas ambiguas o con demasiados decimales dan error y nunca se reinterpretan (R12, R25, R26).
  - Pista en edición: «Vacía un campo para recalcularlo con los otros dos» (R27).
  - El humano confirmó que los km se precarguen con la última lectura aunque no se actualicen.
- **Cambios (web):**
  - Sección «Repostajes» en la ficha (`features/fuel/`): lista ordenada, badge «Lleno»/«Parcial», alta solo en vehículos activos, y borrado con `AlertDialog`.
  - `FuelLogFormDialog` (alta y edición): calcula el tercer valor en vivo; usa `parseFuelNumber` propio (sin tocar `parseDecimal`); `inputMode` numeric/decimal.
  - Errores: 409 → campo de km, 400 → campo de fecha. Las mutaciones invalidan `vehicles.all`.
  - kWh en eléctricos; unidad y moneda según los ajustes del usuario.
- **Gate 2:** el humano pidió que borrar o sobrescribir el valor calculado no lo vuelva a rellenar hasta cambiar otro valor (R28, T17, `useRef userOwned`). Re-revisado y aprobado.
- **Tests:** shared 60, API 190, web 234. Capturas en claro, oscuro y 375 px. `pnpm harness --full` en verde.
- **Revisión:** APPROVED dos veces (`progress/review_fuel-logs-web.md`). Avisos no bloqueantes que quedan:
  - Un repostaje creado por la API con más decimales de los permitidos se redondea o bloquea el guardado al editarlo. No puede pasar desde la UI.
  - Un 0 en cantidad o precio muestra el mensaje genérico de zod.
  - Los errores de `FormField` no están enlazados a su campo: abierta la #26 `form-field-error-a11y` en el backlog.
- El humano preguntó por los impuestos. El cálculo es aritmético (los precios del surtidor ya llevan IVA). Con descuentos en el ticket hay que escribir los tres valores.
- **Gate 2:** merge aprobado por el humano.

## 2026-10-29 — #24 vehicle-stats-api

- **Rama:** `feat/vehicle-stats-api` (SDD, spec en `specs/vehicle-stats-api/`, 22 R / 11 T). `packages/shared` + `apps/api`, sin cambios de BD.
- **Gate 1:** aprobado tras explicar al humano la distancia por mes: se reparte entre lecturas por interpolación lineal por días (la suma cuadra con la distancia recorrida), descartando atribuirla al mes de la lectura.
- **Cambios:**
  - shared: `domain/stats.ts` con funciones puras (distancia recorrida y por mes, tramos de consumo entre llenos, consumo medio ponderado, coste por distancia, coste total de propiedad, gasto por categoría y por mes, `roundMoney`, `computeVehicleStats`) y `schemas/stats.ts` (`vehicleStatsSchema`). `averageDistancePerMonth()` en `domain/odometer.ts`; `byDateThenValue` pasa a exportarse.
  - api: módulo `stats` con `GET /api/vehicles/:id/stats` (sin repositorio propio, reutiliza los de vehículos, repostajes y mantenimiento). `maintenance.spending()` usa `roundMoney`, así que cuadra con `spending.maintenance`.
- **Tests:** shared 75, API 194, web 234. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_vehicle-stats-api.md`). Avisos no bloqueantes: `quantity` de cada tramo redondeada a 3 decimales en la salida; `byDateThenValue` público; `missedPrevious` en el lleno de apertura no invalida el tramo.
- **Pendiente menor:** biome avisa (warning, no error) de una constante `DAY_MS` sin usar en `packages/shared/src/domain/stats.ts`. Quitarla en #25.
- **Gate 2:** el humano preguntó por la «Media anual» de la ficha (60 833 km/año con 5 000 km en 30 días de datos de prueba); se mantiene el umbral de 30 días. Añadida la #27 `mobile-nav-menu` (menú de hamburguesa en móvil) después de #25. Merge aprobado por el humano.

## 2026-10-31 — #25 vehicle-stats-web

- **Rama:** `feat/vehicle-stats-web` (SDD, spec en `specs/vehicle-stats-web/`, 18 R / 12 T). `apps/web` + limpieza en `packages/shared`. Exploración en `progress/explore_vehicle-stats-web_*.md`.
- **Gate 1:** aprobado sin cambios (sección tras Mantenimientos, solo consumo por 100, categorías en barras horizontales).
- **Cambios:**
  - shared: borrada la constante `DAY_MS` sin usar de `domain/stats.ts` (warning de biome pendiente de #24).
  - web: dependencias `recharts` 3.10 y `react-is` 19 (peer explícito). `features/stats/`: `statsQuery` (clave bajo `vehicles.all`, la refrescan las mutaciones existentes), `createStatsFormatters` + `useStatsFormat`, `ChartFigure` con cuatro gráficos (km por mes, consumo por tramo, gasto mensual apilado, gasto por categoría) y `VehicleStatsSection` con cinco cifras (km/año, consumo medio, coste por distancia de combustible y de mantenimiento, coste total con desglose). «—» y explicación cuando falta un dato; estado vacío por gráfico. Textos `stats.*` en es/en. Precarga en el loader de la ficha.
- **Tests:** shared 75, API 194, web 244. Capturas en claro, oscuro, 1024 y 375 px. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_vehicle-stats-web.md`). Avisos no bloqueantes:
  - Punto en `endDate` y barras apiladas no se afirman en tests (jsdom no da layout); se cubren con código y capturas.
  - `format.test.ts` solo detecta regresiones de zona horaria al oeste de UTC; valorar fijar `TZ` en el proyecto `unit`.
  - Barras de mantenimiento con poco contraste en modo oscuro.
  - Recharts suma ~100 kB gzip a la página del vehículo.
- **Gate 2:** el humano preguntó por qué no se testean los gráficos; se explicó la limitación de jsdom y que los E2E con Playwright (fase 7) son el sitio natural para cubrirlo. Merge aprobado por el humano.

## 2026-10-31 — #26 form-field-error-a11y

- **Rama:** `feat/form-field-error-a11y` (`sdd: false`, sin spec; guía: `acceptance`). Solo `apps/web`.
- **Cambios:** `FormField` da un id estable (`useId`) a su error y publica un contexto (`form-field-context.ts`). `Input`, `Select` y `Textarea` lo leen con `useFormFieldControl`: si su `id` coincide con el del campo y hay error, añaden el id del error a su `aria-describedby` (conservando pistas previas) y ponen `aria-invalid`. Ningún formulario modificado.
- **Tests:** web 251 (7 nuevos en `form-field.test.tsx` con `toHaveAccessibleDescription`). `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_form-field-error-a11y.md`). Avisos no bloqueantes:
  - El enlace depende de la convención «control `ui/` con el mismo `id` que el `FormField`»; si se rompe, falla en silencio.
  - `odometer-form.tsx` no usa `FormField` y sus errores siguen sin enlazar.
- **Gate 2:** merge aprobado por el humano sin cambios.

## 2026-10-31 — #27 mobile-nav-menu

- **Rama:** `feat/mobile-nav-menu` (SDD, spec en `specs/mobile-nav-menu/`, 14 R / 11 T). Solo `apps/web`.
- **Gate 1:** aprobado sin cambios (panel lateral derecho, `Dialog` de Radix, viewport decidido en JS con `matchMedia`, botón X extra, `useLogout` extraído).
- **Cambios:** `useMediaQuery` + `DESKTOP_QUERY` (48rem = `md`), `ui/sheet.tsx` sobre el `Dialog` de Radix (`overlayClassName` exportado), `useLogout()` y `navItems` extraídos de `_app.tsx`, `features/navigation/app-navigation.tsx` (`Sidebar` sin cambios visuales + `MobileHeader`/`MobileNavMenu` que se cierra al elegir, Escape, clic fuera y en `onBeforeNavigate`). Textos `nav.openMenu`, `nav.closeMenu`, `nav.menu` en es/en. Helper `mockMediaQuery` en `test/render.tsx`; dos tests de settings lo usan (montan el `routeTree` completo).
- **Tests:** shared 75, API 194, web 260 (9 nuevos). Capturas de escritorio antes/después idénticas píxel a píxel (claro y oscuro) y de móvil 375 px con el panel cerrado y abierto. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_mobile-nav-menu.md`). Avisos no bloqueantes: capturas en scratchpad efímero; `authClient` captura `fetch` al importarse y puede saltarse `mockApi` (un `sign-out` sin cookie llegó a `localhost:3000` durante la depuración, sin efecto); ruido de `scrollTo()` de jsdom; variantes sin `md:` inertes en `Sidebar`.
- **Gate 2:** el humano pidió propuesta para los avisos 2 y 3; se añade la #28 `web-test-isolation` (`sdd: false`). Merge aprobado por el humano.

## 2026-10-31 — #28 web-test-isolation

- **Rama:** `feat/web-test-isolation` (`sdd: false`, sin spec; guía: `acceptance` y avisos 2 y 3 de `progress/review_mobile-nav-menu.md`). Solo tests de `apps/web` + `CONTRIBUTING.md`.
- **Cambios:** `src/test/setup.ts` instala por asignación directa (sobrevive a `vi.unstubAllGlobals()`) un `fetch` diferido antes de importar la app, que delega en el stub vigente o rechaza con `Unmocked request: <MÉTODO> <URL>`; el `afterEach` falla el test si hubo peticiones sin mock. `window.scrollTo` anulado (los 32 avisos venían de la scroll restoration de TanStack Router). `mockApi` ya no responde 404 a rutas no declaradas. Registro en `src/test/unmocked-requests.ts`. Quitado el `vi.hoisted` de `app-navigation.test.tsx`. Seis tests de mantenimiento y odómetro declaran sus peticiones incidentales (`GET /config`, `/schedules`, `/settings`) sin tocar asertos.
- **Tests:** shared 75, API 194, web 263 (3 nuevos en `setup.test.tsx`). 0 avisos `scrollTo`. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_web-test-isolation.md`). Avisos no bloqueantes: hay que declarar todas las peticiones en `mockApi`; una petición sin mock tras el último test de un fichero se bloquea pero no falla nada.
- **Gate 2:** el humano preguntó si los avisos suponían un problema; se verificó en código que no (riesgo teórico adicional: una petición tardía de un test se atribuiría al siguiente). Merge aprobado por el humano.

## 2026-11-01 — #29 sale-report-pdf

- **Rama:** `feat/sale-report-pdf` (SDD, spec en `specs/sale-report-pdf/`, 25 R / 14 T). Primera feature de la fase 6; antes se partió la fase en #29–#33 y se anotaron las decisiones en `docs/PLAN.md`. Exploración en `progress/explore_sale-report-pdf_{data,infra}.md`.
- **Gate 1:** aprobado sin cambios (nº y gasto solo de mantenimientos incluidos, km y gráfico con todas las lecturas; tabla ascendente; portada como cabecera; gráfico de línea del odómetro; booleanos `true/false/1/0`; rate limit 10/min; nombre `ikrive-<slug>-<fecha>.pdf`).
- **Cambios:** `buildSaleReport` + `SALE_REPORT_TEXTS` (es/en) + `saleReportFileName` en `packages/shared/src/domain/sale-report.ts` y `saleReportQuerySchema` (`z.stringbool`) en `schemas/reports.ts`. Módulo `apps/api/src/modules/reports/` con `generate(ownerId, vehicleId, options)` (frontera para #30 y #32), ruta `GET /api/vehicles/:id/report.pdf` y documento react-pdf con fuentes `.woff` de `@fontsource`. `contentDisposition` movido a `apps/api/src/lib/http.ts`. `jsx: react-jsx` en la API, sin lib DOM. Dockerfile sin cambios.
- **Tests:** shared 92, API 203, web 263 (17 nuevos en shared, 9 de integración con `unpdf`). Capturas del PDF en es/en, con datos ocultos y vacío; build de Docker e informe descargado desde el contenedor. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_sale-report-pdf.md`). Avisos no bloqueantes: el texto libre (alias, versión, títulos) puede contener datos ocultos; el eyebrow espaciado se extrae como `I N F O R M E …`; rate limit por IP saltable con `X-Forwarded-For` sin proxy (ya pasaba con el global); `/app/dist/dist` duplicado en la imagen (previo).
- **Gate 2:** el humano aceptó avisar del texto libre en #31 (criterio añadido) y pidió prohibir a reviewer y spec-author escribir en `apps/`, `packages/` y `docker/` también por shell (el reviewer creó y borró un test temporal). Merge aprobado por el humano.

## 2026-11-01 — #30 sale-report-invoices

- **Rama:** `feat/sale-report-invoices` (SDD, spec en `specs/sale-report-invoices/`, 20 R / 15 T). Solo `apps/api` y `packages/shared`.
- **Gate 1:** el humano preguntó por los riesgos; se añadió un tope total de anexos por informe `REPORT_MAX_ANNEX_MB` (100 por defecto): se mide `attachments.size` antes de cargar, se salta el que no cabe y se sigue con los siguientes, aviso propio y `warn`, siempre 200. Resto aprobado (referencias en columna «Anexos» + lista, sin páginas separadoras; nombre original del fichero; cualquier ilegible se omite con aviso; imágenes ≤ 2000 px sin ampliar, WebP→PNG; pie «n / total» solo del informe).
- **Cambios:** `includeInvoices` en `saleReportQuerySchema`; modelo con referencias `A<n>`, columna `annexes` y sección `annexes` (avisos `unreadable`/`size_limit`, es/en). API: `pdf-lib`, `toAnnexImage` (sharp), `pdf/annexes.ts` (`loadAnnex`, `fitImage`, `appendAnnexes`), servicio con adjuntos, `storage`, tope y `request.log`; anexado en el orden de `report.annexes.items`. Documentado en README y `.env.example`.
- **Tests:** shared 98, API 215, web 263. `pnpm harness --full` en verde.
- **Revisión:** CHANGES_REQUESTED (R18 sin test que distinguiera tope total de tope por fichero) → APPROVED (`progress/review_sale-report-invoices.md`). Avisos no bloqueantes: R16 «no leer» sin comprobación vía `warn`; orden interno de páginas de un mismo PDF no discriminado; `toAnnexImage` sin test unitario; el orden de anexado no tiene test discriminante (con el repo real ambos órdenes coinciden).
- **Gate 2:** el humano pidió cubrir avisos: anexar por `report.annexes.items` (Map por id), tests de PDF sin páginas / imagen que no decodifica y de ilegible que no consume tope. Re-revisión APPROVED. Merge aprobado por el humano.

## 2026-11-02 — #31 sale-report-web

- **Rama:** `feat/sale-report-web` (SDD, spec en `specs/sale-report-web/`, 18 R / 15 T). Solo `apps/web`.
- **Gate 1:** aprobado sin cambios (botón junto a «Editar» en cualquier estado; `fetch` + blob para tener carga y errores; solo se envían las opciones marcadas; sin toast de éxito; un único toast de error, incluido 429; casillas desmarcadas en cada apertura; nombre de respaldo con `saleReportFileName`).
- **Cambios:** `api.download` + `toApiError` en `lib/api-client.ts`; `downloadBlob` en `lib/download.ts` (también lo usa `downloadIcs`); `features/reports/` con `saleReportPath`, `fileNameFromContentDisposition`, `hidesAnything`, `useDownloadSaleReport` y `SaleReportDialog` (casillas de matrícula/VIN condicionales, avisos de texto libre y de facturas en región `aria-live`, «Generando…», toast de error). Botón en la ficha del vehículo; textos `saleReport.*` en es/en. `mockApi` admite `headers` y cuerpo `Blob`.
- **Tests:** shared 98, API 215, web 277. Capturas en claro/oscuro/móvil. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_sale-report-web.md`). Avisos no bloqueantes: `lib/api-client.ts` importa de `features/reports` (sin ciclo, ya había precedente); R1 sin test de ruta; capturas en scratchpad efímero.
- **Gate 2:** el humano pidió aplicar los avisos 1 (quitar `empty:hidden` de la región `aria-live`, ahora `not-empty:mt-5`) y 2 (`onError` en el `useMutation` para que el toast salga aunque se cierre el diálogo). Re-revisión APPROVED. Merge aprobado por el humano.

## 2026-11-02 — #32 report-shares-api

- **Rama:** `feat/report-shares-api` (SDD, spec en `specs/report-shares-api/`, 21 R / 11 T). Solo `apps/api` y `packages/shared`. Exploración en `progress/explore_report-shares-api_patterns.md`.
- **Gate 1:** aprobado sin cambios (enlaces de vehículos archivados/vendidos siguen sirviendo y se pueden crear; cuerpo con booleanos JSON y `expiresInDays` 1–90, 30 por defecto; ruta pública `GET /api/public/reports/:token` con rate limit propio de 10/min por IP que cuenta los 404; estado derivado revoked > expired > active, caducidad = ahora + días × 24 h; revocar idempotente conservando la primera fecha; sin límite ni purga de enlaces; R21 extra: el token no aparece en logs, ya cubierto por `redactUrl`).
- **Cambios:** shared: `REPORT_SHARE_STATUSES`, `schemas/report-shares.ts` y `reportShareStatus` en `domain/report-shares.ts`. API: tabla `report_shares` (selector único + hash SHA-256 del verificador, opciones, `expires_at`, `revoked_at`, cascada con el vehículo) con migración `0010_report_shares.sql`; módulo `modules/report-shares/` reutilizando `lib/tokens.ts` y `reports.generate`; rutas autenticadas `POST/GET/DELETE /api/vehicles/:id/report-shares` y pública con `inline`, `private, no-store`, `noindex`, `nosniff`.
- **Tests:** shared 105, API 234, web 277. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_report-shares-api.md`). Avisos no bloqueantes: `hidePrices` sin test sobre el PDF público; el rate limit cuenta los 404 (decisión de Gate 1).
- **Gate 2:** el humano pidió añadir el test de `hidePrices` (`hides the prices`, pasó sin cambiar código de producción) y mantener el rate limit. Se explicó cómo probarlo en red local con `BASE_URL` = IP del PC. Re-revisión APPROVED. Merge aprobado por el humano.

## 2026-11-02 — #33 report-shares-web

- **Rama:** `feat/report-shares-web` (SDD, spec en `specs/report-shares-web/`, 22 R / 15 T). `apps/web`, con un cambio pequeño en `apps/api` y `packages/shared`. Cierra la fase 6.
- **Gate 1:** el humano pidió ampliar la detección de hosts locales (además de loopback, privadas, link-local y ULA: `100.64.0.0/10`, `.local`, `.lan`, `.home.arpa`, `.internal` y nombres sin punto; `*.ts.net` sigue siendo público) y que el leader dé siempre recomendaciones sobre decisiones discutibles y riesgos en Gate 1 (añadido a `leader.md`). Resto aprobado (indicador `localBaseUrl` en vez de la URL; se puede crear con `BASE_URL` local; URL visible solo hasta cerrar el diálogo; sin toasts de éxito; caducados y revocados siguen en la lista).
- **Cambios:** shared: `localBaseUrl` en `clientConfigSchema`. API: `lib/base-url.ts` (`isLocalHost`, `isLocalBaseUrl`) y `GET /api/config` lo devuelve, calculado al arrancar. Web: `components/copy-url-field.tsx` extraído del feed iCal (`calendarFeed.copy` → `common.copy`), queries y mutaciones de report shares, `ReportSharesSection` (caducidad 7/30/90, crear, copiar, aviso local, listado con estados, revocar con `AlertDialog`) en el diálogo del informe, `features/reports/warning.tsx`, textos `reportShares.*` en es/en. `docs/PLAN.md`: fase 6 ✅.
- **Tests:** shared 105, API 238, web 289. Capturas en claro/oscuro/móvil. `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_report-shares-web.md`). Avisos no bloqueantes: Enter en el campo de la URL descarga el PDF (envío implícito, inocuo); tras un segundo intento fallido sigue la URL del primero; `::` no se trata como local; capturas en scratchpad efímero.
- **Gate 2:** el humano pidió mover «Descargar»/«Cancelar» al final del diálogo, tras la sección de enlaces. Re-revisión APPROVED. Resto de avisos aceptados. Merge aprobado por el humano.

## 2026-11-02 — #34 data-export-api

- **Rama:** `feat/data-export-api` (SDD, spec en `specs/data-export-api/`, 19 R / 13 T). `apps/api` y `packages/shared`. Primera feature de la fase 7, que se repartió en #34–#42 (export, import y web; usuarios para el admin API y web; PWA; imagen Docker; E2E; docs y release v0.1.0).
- **Gate 1:** aprobado sin cambios (export por usuario; se incluyen las fotos de los vehículos; canales sin token con `hasToken`; un fichero perdido en disco se omite con `warn`; sin perfil, notificaciones in-app, enlaces públicos ni feed iCal; `yazl` frente a `archiver`/`fflate`).
- **Cambios:** shared: `dataExportSchema` versionado (`DATA_EXPORT_FORMAT_VERSION = 1`) con `superRefine` de integridad (ids únicos, referencias en el mismo vehículo, rutas de fichero generadas) y helpers `attachmentExportPath`/`photoExportPath`. API: `storage.exists`, módulo `modules/data-export/` (repositorio por `ownerId`, servicio que construye el documento anidado por vehículo y un zip en streaming con `yazl` abriendo un fichero a la vez) y `GET /api/me/export` (`attachment`, `no-store`). Dependencias: `yazl`, y `yauzl` solo para los tests.
- **Tests:** shared 111, API 251, web 289. `pnpm harness --full` en verde y `docker build` OK.
- **Revisión:** CHANGES_REQUESTED (un error de lectura de un fichero a mitad del zip tumbaba el proceso por `'error'` sin manejar) → APPROVED (`progress/review_data-export-api.md`), verificado contra el servidor real con ficheros ilegibles y descargas abortadas. Avisos no bloqueantes: el esquema no limita la longitud de las cadenas, así que el import (#35) debe acotar el tamaño del zip y de `data.json`.
- **Gate 2:** merge aprobado por el humano sin cambios.

## 2026-11-03 — #35 data-import-api

- **Rama:** `feat/data-import-api` (SDD, spec en `specs/data-import-api/`, 27 R / 16 T). `apps/api` y `packages/shared`.
- **Gate 1:** aprobado sin cambios (añade, no sobrescribe; 409 si `currency`/`distanceUnit`/`volumeUnit` no coinciden y el resto de ajustes se ignoran; canales con token omitidos y contados en `skipped`, los demás revalidados con el esquema estricto; fotos guardadas tal cual si son WebP decodificable; `IMPORT_MAX_MB` = 1024, `data.json` ≤ 32 MiB, ≤ 50 000 entradas; 413 tamaños, 415 tipos, 400 el resto; sin revalidar reglas de negocio; el import no crea notificaciones).
- **Cambios:** shared: `dataImportSummarySchema`. API: `IMPORT_MAX_MB`, `PayloadTooLargeError` y `errors[]` en `AppError`/problem; `lib/zip-reader.ts` sobre `yauzl` (límites declarados, `validateEntrySizes`, entradas cifradas/duplicadas/inseguras → 400); módulo `modules/data-import/` (zip a `DATA_DIR/tmp`, validación de tipo real con `detectAttachmentType`/`assertDecodableImage`, ficheros primero y una sola transacción con ids nuevos y remapeo, borrado compensatorio) y `POST /api/me/import`. `yauzl` pasa a dependencia. README y `.env.example`.
- **Tests:** shared 111, API 277, web 289. `pnpm harness --full` en verde.
- **Revisión:** 3 vueltas (la tercera autorizada por el humano). V1: multipart sin boundary de cierre colgaba la petición y dejaba el zip temporal abierto; faltaban tests de R18 y R25. V2: cuelgue resuelto, pero en varios chunks daba 500. V3: errores del origen → 400, de escritura → 500. APPROVED (`progress/review_data-import-api.md`), verificado contra el servidor real. Avisos: la subida de adjuntos/foto responde 500 a un multipart incompleto (→ #43); flake puntual en `use-user-locale.test.tsx`; el test del 500 por escritura no vale como root.
- **Gate 2:** el humano pidió añadir #43 `truncated-upload-400` (`sdd: false`) al backlog. Merge aprobado.

## 2026-11-03 — #36 data-portability-web

- **Rama:** `feat/data-portability-web` (SDD, spec en `specs/data-portability-web/`, 11 R / 9 T). Solo `apps/web`; sin cambios en API, shared ni BD.
- **Gate 1:** aprobado sin cambios (export como enlace nativo `<a download>` sin toast si falla; error traducido por estado con el `detail` de la API como descripción; el diálogo avisa de que moneda y unidades deben coincidir; sin límite de tamaño en el cliente; sección al final de Ajustes).
- **Cambios:** `features/data-portability/` (`import.ts` con `IMPORT_ACCEPT` e `importErrorKey`, `queries.ts` con `EXPORT_URL` y `useImportData` que invalida `vehicles.all` y `notificationChannels.all`, `DataPortabilitySection` con enlace de export, input oculto, `AlertDialog` de confirmación, «Importando…», resumen de 8 contadores y aviso de canales omitidos), montada en `routes/_app/settings.tsx`; textos `dataPortability.*` en es/en.
- **Tests:** shared 111, API 277, web 299. Capturas claro/oscuro/móvil con un import real. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_data-portability-web.md`). Avisos no bloqueantes: `mutateAsync` + `try/catch` para que el toast salga aunque se salga de Ajustes; el toast de éxito espera al refetch; el test de R5 inspecciona el `FormData` (limitación de jsdom); capturas en scratchpad efímero.
- **Gate 2:** el humano preguntó por los duplicados al importar dos veces el mismo zip; se añadió #44 `import-dedupe` (`sdd: true`) al backlog. Merge aprobado.

## 2026-11-03 — #37 admin-users-api

- **Rama:** `feat/admin-users-api` (SDD, spec en `specs/admin-users-api/`, 22 R / 16 T). `apps/api` y `packages/shared`. Exploraciones previas en `progress/explore_admin-users-api_{auth,data}.md` (los agentes Explore son de solo lectura; el leader guardó sus informes).
- **Gate 1:** aprobado sin cambios (endpoints propios frente al plugin `admin` de Better Auth; 409 para último admin y uno mismo; solo cuentan los admins activos; un admin puede degradarse si queda otro; cambiar rol no cierra sesiones; sin paginación; acciones idempotentes; login de un desactivado → 403 de Better Auth). El humano pidió añadir a #38 el mensaje específico de cuenta desactivada en el login.
- **Cambios:** shared: `USER_STATUSES`, `ADMIN_USER_LOCK_REASONS`, `adminUserLocks` (función pura) y esquemas `adminUser*`. API: columna `user.disabled_at` (migración 0011), hook `session.create.before` que bloquea a los desactivados, módulo `modules/admin-users/` (`GET /api/admin/users`, `PUT /:id/role`, `POST /:id/disable`, `POST /:id/enable`, `DELETE /:id`; borrado con cascada FK y ficheros después con log si fallan). `docs/PLAN.md`: `user.disabled_at` en el modelo de datos.
- **Tests:** shared 117, API 293, web 299. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_admin-users-api.md`). Desviación aceptada: `requireAdmin` en `preValidation` (no `preHandler`) para que 401/403 precedan al 400. Seguridad revisada sin bypass. Avisos: el test de R11 no afirma todas las tablas en cascada; JSON mal formado de un no admin → 400; desactivar no corta feed ni enlaces públicos (→ #45); revisar si se activa `cookieCache`.
- **Gate 2:** el humano preguntó qué cuenta es la admin de la instancia local y pidió añadir #45 `disabled-user-public-access`. En la pasada final apareció un flake en web (`settings-page.test.tsx › saves the reminder hour`, `findByLabelText` sin encontrar la etiqueta, 1 de 5 ejecuciones), ajeno a esta feature. Merge aprobado.

## 2026-11-04 — #38 admin-users-web

- **Rama:** `feat/admin-users-web` (SDD, spec en `specs/admin-users-web/`, 25 R / 15 T). Solo `apps/web`; sin cambios en API, shared ni BD.
- **Gate 1:** el leader propuso y el humano aprobó pedir confirmación al quitarse uno mismo el rol de admin (R24, R25). Resto sin cambios: ruta `/admin/users` con la entrada «Usuarios» antes de Ajustes; desactivar/reactivar sin confirmación y borrar con `alertdialog`; 403 en el sign-in = cuenta desactivada, sin cambios en la API; 409 con mensaje traducido propio que recarga la lista; se muestra el nº de vehículos.
- **Cambios:** `features/admin-users/` (`adminUsersQuery` y cuatro mutaciones que invalidan la lista en `onSettled`, `adminUserErrorKey`, `UserRow` con selector de rol controlado, `DemoteSelfDialog`, `DeleteUserDialog` y motivos de bloqueo con `aria-describedby`, `AdminUsersPage`); ruta `/_app/admin/users` con guarda `beforeLoad`; `navItemsFor(role)` con entrada `adminOnly`; `signInErrorKey` en el login; textos `nav.users`, `auth.accountDisabled` y `adminUsers.*` en es/en.
- **Tests:** shared 117, API 293, web 322. Capturas claro/oscuro/móvil (scratchpad efímero).
- **Revisión:** APPROVED a la primera (`progress/review_admin-users-web.md`). Avisos: `login-page.test.tsx` usa `findBy*` tras cargar el chunk perezoso de `/login` y un import estático de `@/lib/auth-client` que debería ir a `src/test/setup.ts` (ambos anotados en #46); `meQuery` en caché 5 min tras ser degradado por otro admin (aceptado en el spec).
- **Gate 2:** `pnpm harness --full` intermitente por el flake de #46 (`settings-page.test.tsx`, también `use-user-locale.test.tsx`), ajeno a esta feature y sin agravarlo según las mediciones del reviewer; el humano decidió no bloquear #38 y abordar #46 a continuación. Pasada final en verde. Merge aprobado.

## 2026-11-04 — #46 settings-test-flake

- **Rama:** `feat/settings-test-flake` (`sdd: false`, sin spec ni Gate 1). Solo tests de `apps/web` y una línea de `CONTRIBUTING.md`.
- **Orden:** el humano pidió hacer #46 antes que #39 `pwa`. El spec de `pwa` (ya en `spec_ready`) se guardó en `git stash` mientras tanto.
- **Causa:** `autoCodeSplitting` hace que el primer test de cada fichero importe en frío el chunk de la ruta (0,85–1,8 s con la suite cargada), dentro del 1 s del primer `findBy*`.
- **Cambios:** nuevo helper `src/test/render-app.tsx` › `renderApp(path)`, que precarga los chunks de todas las rutas antes de renderizar; `setup.ts` importa `@/lib/auth-client` tras el shim de `fetch`. Migrados `settings-page`, `use-user-locale`, `login-page` y `admin-route`. No se ha subido ningún timeout.
- **Tests:** shared 117, API 293, web 322. 20/20 ejecuciones seguidas de la suite web con los tests de la API en paralelo (y 6/6 más del reviewer). `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_settings-test-flake.md`). Avisos: un `vi.mock('@/lib/auth-client')` futuro podría no aplicarse porque `setup.ts` ya lo importa; la precarga del primer test de cada fichero crece con el árbol de rutas.
- **Gate 2:** merge aprobado.

## 2026-11-04 — #39 pwa

- **Rama:** `feat/pwa` (SDD, spec en `specs/pwa/`, 17 R / 18 T). `apps/web` y una cabecera en `apps/api`; sin cambios en BD, shared ni Docker.
- **Gate 1:** aprobado con un cambio: en la T17, `playwright-core` vía `pnpm dlx`, sin añadirlo como dependencia (eso es de #41). Resto sin cambios: `generateSW` + `registerType: 'prompt'`; `/api/` en `navigateFallbackDenylist` y sin `runtimeCaching`; icono maskable nuevo; `no-cache` explícito; manifest sin `lang` ni `description`. El spec esperó en `git stash` mientras se hacía #46.
- **Cambios:** `features/pwa/` (`config.ts` con manifest y Workbox, controlador del SW inyectable sobre `virtual:pwa-register`, `UpdatePrompt`, `OfflineBanner` con `useOnlineStatus`, `isNetworkError`, `RouteErrorScreen` como `errorComponent` de `_app`, `login`, `register` y por defecto); `icon-maskable-512.png`; textos `pwa.*` en es/en; API: `setHeaders` con `no-cache` en `sw.js`, `manifest.webmanifest` e `index.html`. Dependencias: `vite-plugin-pwa` (dev) y `workbox-window` (necesaria con pnpm estricto).
- **Tests:** shared 117, API 296, web 342. Verificación manual repetida tras un reinicio del PC: build, `curl` de cabeceras, Chrome con `playwright-core` (SW activo, recarga offline, PDF público no cacheado, aviso de versión) en claro, oscuro y móvil. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_pwa.md`). Avisos: `OfflineBanner` en el flujo y no `fixed` (se pierde al hacer scroll y ~37 px de scroll de más en escritorio offline); el plugin añade `lang: "en"` al manifest; cualquier `TypeError` cuenta como error de red; sin test de `/register` offline; `UpdatePrompt` tapa el final del contenido en móvil.
- **Gate 2:** el humano probó la PWA en local y aprobó el PR.

## 2026-11-05 — #40 docker-image-slim

- **Rama:** `feat/docker-image-slim` (SDD, spec en `specs/docker-image-slim/`, 21 R / 13 T). `apps/api` (build y fuentes del PDF), `docker/` y CI; sin cambios en BD, HTTP, shared ni web.
- **Gate 1:** aprobado sin cambios: runtime `node:24-alpine` (la base bookworm-slim ya pesaba 249 MB); tamaño = suma de capas de `docker history`, umbral 250 000 000 B; `pdfkit` como tercer externo (no se puede empaquetar por sus `require('#standard-fonts/…')`) fijado a 0.20.1; sin sourcemaps en la imagen; CI construye y prueba también arm64.
- **Cambios:** `tsup.config.ts` (bundle completo salvo `RUNTIME_EXTERNALS` = `better-sqlite3`, `sharp`, `pdfkit`; banner `createRequire`; `dist/package.json`, `dist/migrations`, `dist/fonts`); `font-files.ts` + `resolveReportFont` (bundle → `@fontsource`); Dockerfile en tres etapas (`build` en `$BUILDPLATFORM`, `natives` con `npm install` + `prune-runtime.mjs`, `runtime` alpine con `USER node`); `docker/image-size.mjs` y `docker/smoke.mjs`; job `docker` de CI con amd64 + arm64, tamaño, smoke, `job.js reminders`, uid 1000 y nativos en arm64.
- **Resultado:** amd64 233,4 MB y arm64 228,0 MB (antes ~670 MB).
- **Tests:** API 303, web 342, shared en verde. `pnpm harness --full` en verde. Verificación local de las dos arquitecturas (arm64 con QEMU/binfmt registrado en el host por decisión del humano).
- **Revisión:** CHANGES_REQUESTED en la primera vuelta (arm64 sin construir ni medir: R9, R10, R19, R20). En la vuelta 1 el implementer anotó arm64 = 176,0 MB; el leader lo volvió a medir (228,0 MB) y corrigió la cifra. APPROVED en la segunda (`progress/review_docker-image-slim.md`). Avisos: margen de ~17 MB (amd64) y ~22 MB (arm64), con 3,7 MB de `pdfkit/.yarn` aún podables; el job `docker` no se había ejecutado aún en GitHub Actions; la caché `gha` con scope no se comparte con `release.yml`; `PLAN.md` dice todavía que no hay remoto (ajeno).
- **Gate 2:** el humano preguntó cómo probarlo con `docker compose up -d` (respuesta: `--build`, sin subir nada). Merge aprobado.

## 2026-11-05 — #41 e2e-playwright

- **Rama:** `feat/e2e-playwright` (SDD, spec en `specs/e2e-playwright/`, 17 R / 16 T). Nuevo paquete de workspace `e2e/`, script raíz `test:e2e`, job `e2e` de CI, una línea en el Dockerfile y docs; sin cambios en `apps/` ni `packages/`.
- **Gate 1:** aprobado sin cambios: `test:e2e` hace `pnpm build` siempre; paquete `e2e/` en la raíz (+ `COPY e2e/package.json` en el Dockerfile); una IP por test con `x-forwarded-for` para no chocar con los rate limits; sesión de admin compartida creada por el proyecto `setup`; `retries: 0`, solo Chromium, service workers bloqueados.
- **Cambios:** `e2e/server.mjs` (build de producción con `DATA_DIR` temporal que se borra al salir); `playwright.config.ts` (proyectos `setup`, `chromium` y `data-portability`; trazas y capturas solo si falla); `tests/fixtures.ts` (`t()` sobre `es.json`, IP por test, `uniquePlate`, `createVehicle`); 6 tests (registro admin, vehículo, mantenimiento con adjunto, repostajes + consumo, PDF de venta, export/import); guard Vitest `no-fixed-waits`; job `e2e` con artefactos 14 días si falla.
- **Desviaciones aceptadas:** proyecto `data-portability` con `workers: 1` (dos imports en paralelo se duplican entre sí) y `.first()` en `vehicles.spec.ts`; `gracefulShutdown: SIGTERM` para que se borre el `DATA_DIR`.
- **Tests:** E2E 6/6, por spec en solitario y `--repeat-each=3` (16/16). `pnpm harness --full` en verde (shared 117, API 303, web 342, e2e 1). Imagen 233,4 MB.
- **Revisión:** APPROVED a la primera (`progress/review_e2e-playwright.md`). Avisos: `.dockerignore` no excluye los artefactos de `e2e/` ni `e2e/.auth/` (→ backlog #47 `dockerignore-e2e-artifacts`); `fuel-stats` depende del DOM de la tarjeta y del literal `6 L/100 km`; `e2e/package.json` solo declara Playwright. El aviso del import en paralelo se añadió a `CONTRIBUTING.md` en el cierre.
- **Gate 2:** merge aprobado.

## 2026-11-05 — #47 dockerignore-e2e-artifacts

- **Rama:** `feat/dockerignore-e2e-artifacts` (`sdd: false`, sin spec ni Gate 1). Solo `.dockerignore`. Surgió del aviso del reviewer en Gate 2 de #41.
- **Cambios:** patrones `**/` para `coverage`, `*.tsbuildinfo`, `.tanstack`, `data`, `*.db`, `*.db-*`, `.env`, `.env.local`, `.env.*.local`, `playwright-report` y `test-results`; `e2e/.auth`. Hallazgo: antes entraban en el contexto la BD de desarrollo y sus uploads (`apps/api/data/`), porque `data` solo cubría la raíz. `.env.example` sigue entrando.
- **Vuelta 1 (petición del humano en Gate 2):** excluir también `.claude` (incluye `settings.local.json`) y `.agents`. Contexto de build: ~865 → 639 ficheros; los únicos versionados que salen son los 8 de `.claude/`.
- **Tests:** `docker build` + `smoke.mjs`, job `reminders` y `id -u` = 1000 en verde. `pnpm harness --full` en verde.
- **Revisión:** APPROVED en las dos pasadas (`progress/review_dockerignore-e2e-artifacts.md`).
- **Gate 2:** merge aprobado.

## 2026-11-06 — #43 truncated-upload-400

- **Rama:** `feat/truncated-upload-400` (`sdd: false`, sin spec ni Gate 1). Solo `apps/api`. La sesión se cortó por un apagado del PC con el código casi terminado; se reanudó el mismo implementer.
- **Cambios:** nuevo `src/lib/uploads.ts` con `receiveToFile` (la `receive` de import, movida sin cambios) y `receiveToBuffer` (envuelve `toBuffer()`); adjuntos, foto del vehículo e import lo usan. Una subida sin boundary de cierre o cortada responde 400 problem+json en vez de 500, sin dejar ficheros ni filas. Helper de test `incompleteMultipart`.
- **Vuelta 1 (petición del humano en Gate 2, aviso 1 del reviewer):** los dos helpers relanzan tal cual cualquier error con `statusCode` 4xx (no solo `FST_REQ_FILE_TOO_LARGE`); el fallo del disco sigue en 500. Tests unitarios en `test/uploads.test.ts`.
- **Tests:** API 312, web 342, shared 117, e2e 1. `pnpm harness --full` en verde. Una pasada dio 1 fallo intermitente sin identificar en `apps/api`; 3 + 5 + 15 repeticiones posteriores en verde.
- **Revisión:** APPROVED en las dos pasadas (`progress/review_truncated-upload-400.md`). Aviso: un error de la subida con un 5xx explícito acabaría en 400 (hoy `@fastify/multipart` no lo lanza); el humano lo mantiene.
- **Gate 2:** merge aprobado.

## 2026-11-06 — #44 import-dedupe

- **Rama:** `feat/import-dedupe` (SDD, spec en `specs/import-dedupe/`, 13 R / 14 T). Shared, API (tabla + migración `0012_data_imports`) y web.
- **Gate 1:** aprobado sin cambios: problem `type` propio `urn:ikrive:problem:duplicate-import`; borrar los vehículos importados no libera la huella; orden 400 documento > 409 repetido > 409 ajustes; matrícula/VIN normalizados a mayúsculas y solo letras/dígitos, comparados también con archivados y vendidos; imports anteriores sin huella se aceptan una vez.
- **Cambios:** `data_imports` (`userId` + `dataSha256` únicos, `ON DELETE CASCADE`); la fila es el primer `INSERT` de la transacción del import y la violación del `UNIQUE` se traduce al 409 repetido (rollback + borrado de ficheros); comprobación previa tras `parseDocument`; `AppError`/`ConflictError` con `type` opcional; `normalizeVehicleIdentifier` y `findMatchingVehicles` en shared; `matchingVehicles` en el resumen; toast `errors.duplicate` y aviso `role="status"` en Ajustes (es/en).
- **Tests:** shared 119, API 321, web 346, e2e 1. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_import-dedupe.md`). Avisos: `isUniqueViolation` acepta cualquier `SQLITE_CONSTRAINT_UNIQUE`, no solo el índice de `data_imports`; `findMatchingVehicles` se calcula tras el commit (si lanzara, se borrarían ficheros de un import confirmado); toasts de `sonner` blancos en modo oscuro (preexistente).
- **Gate 2:** merge aprobado sin aplicar los avisos.

## 2026-11-06 — #45 disabled-user-public-access

- **Rama:** `feat/disabled-user-public-access` (SDD, spec en `specs/disabled-user-public-access/`, 12 R / 17 T). Solo `apps/api`; sin cambios en BD, shared ni web.
- **Gate 1:** aprobado sin cambios: filtro en la consulta del selector (token válido de desactivado indistinguible de uno inventado, también en tiempo); `cache-control: private, no-store` en todas las respuestas de las rutas públicas, 404 incluidos; los jobs omiten por completo al desactivado y al reactivar la siguiente ejecución crea los avisos aún pendientes; las notificaciones in-app existentes se conservan; `evaluated` no cuenta a los desactivados.
- **Inventario:** se filtran feed iCal, informe público, `reminders`, `odometer-nudge` y dispatcher (defensa en profundidad). Sin cambios: sesiones (#37), `verification` (sin reset ni verificación de email configurados), rutas con sesión; no hay emails.
- **Cambios:** `db/filters.ts` con `activeUserFilter` (también en `countActiveAdmins`); `innerJoin(user)` + filtro en `findBySelector` de calendario e informe, `listForActiveVehicles`, `listActiveForOdometerNudge` y `listEnabledByUsers`; hook `onSend` con `cache-control` en los plugins encapsulados `calendarFeedRoutes` y `publicReportRoutes`.
- **Tests:** API 335, web 346, shared 119, e2e 1. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_disabled-user-public-access.md`). Avisos: sin test que afirme que otras rutas no reciben el `cache-control` (lo garantiza la encapsulación de Fastify); futuros accesos por token o jobs deben usar `activeUserFilter`.
- **Gate 2:** merge aprobado.

## 2026-11-06 — #42 release-v0-1-0

- **Rama:** `feat/release-v0-1-0` (SDD, spec en `specs/release-v0-1-0/`, 17 R / 16 T). Docs, `e2e/` y versiones; en producción solo `apps/api/src/config.ts` (exporta `ENV_VARIABLES`, sin cambio de comportamiento).
- **Gate 1:** aprobado tras un cambio pedido: se quitan los tests de contenido que solo valen para la v0.1.0 (versión, CHANGELOG, fase 7, roadmap); R13–R16 se verifican en revisión. Guía aparte `docs/self-hosting.md` con README reducido; 7 capturas versionadas en español.
- **Cambios:** `pnpm screenshots` (config Playwright aparte, `e2e/server-config.ts` compartido, seed propio por API con fechas relativas) genera 7 PNG en `docs/screenshots/` (1,4 MB); guía de instalación, variables, copias (volumen y export/import), exposición a internet y jobs manuales; README reescrito; `CHANGELOG.md` `[0.1.0] - 2026-11-06`; los 5 `package.json` en 0.1.0; fase 7 «✅ Hecha» en `docs/PLAN.md`.
- **Tests:** API 336, web 346, shared 119, e2e 6. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_release-v0-1-0.md`). Avisos: matrícula desbordada en la tarjeta de vehículo a 1280 px (visible en las capturas de portada), fondo de la barra lateral cortado en `vehicle-detail.png`, `IKRIVE_VERSION` sin build-arg es `0.0.0`, `.env.example` sugiere `DATA_DIR=./data`, restauración puede necesitar `sudo`.
- **Gate 2:** merge aprobado; los avisos pasan a #48 `pre-release-polish`, que va antes del tag `v0.1.0`. El tag no se ha creado.

## 2026-11-06 — #48 pre-release-polish

- **Rama:** `feat/pre-release-polish` (`sdd: false`, sin spec ni Gate 1). Avisos 1–5 del reviewer en Gate 2 de #42, antes del tag `v0.1.0`.
- **Cambios:** `VehicleCard` con `min-w-0` en la cadena del grid y el chip de matrícula `truncate max-w-[50%]` con `title` (nuevo prop opcional en `Plate`); `captureWholePage` en el script de capturas (agranda el viewport en lugar de `fullPage`, con `expect.poll` a la altura del `aside`); `dashboard.png`, `vehicles.png` y `vehicle-detail.png` regeneradas; `docs/self-hosting.md` (`IKRIVE_VERSION` = `0.0.0` sin build-arg, `sudo` al restaurar) y `.env.example` (`DATA_DIR=/data`).
- **Tests:** API 336, web 348, shared 119, e2e 6. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_pre-release-polish.md`). Avisos: el subtítulo de la tarjeta se trunca a 1280 px; sin captura de la tarjeta en oscuro; matrículas de `/odometer` y de la ficha sin tocar.
- **Gate 2:** merge aprobado, con orden explícita de crear y subir el tag `v0.1.0` tras el merge.

## 2026-11-09 — #49 mobile-auth-api

- **Rama:** `feat/mobile-auth-api` (SDD, spec en `specs/mobile-auth-api/`, 20 R / 23 T). Solo `apps/api` y docs; sin cambios en BD, shared, web ni Docker.
- **Gate 1:** aprobado sin cambios: `TRUSTED_ORIGINS` con `capacitor://localhost,https://localhost` por defecto (vacía = ningún origen); CORS sin credenciales y solo en `/api/*`; token firmado y crudo aceptados; vida del token = la de la sesión; preflight de origen no permitido → 404.
- **Durante la implementación:** Better Auth 1.7.7 salta la comprobación de origen con `NODE_ENV=test`; el humano elige fijar `advanced.disableOriginCheck: false` (sin efecto en producción) y que el helper `signUp` use el `BASE_URL` de la app (design › «Comprobación de origen en tests», T19a).
- **Cambios:** plugin `bearer()` de Better Auth; `TRUSTED_ORIGINS` validada con zod en `config.ts` y añadida a `trustedOrigins`; `plugins/cors.ts` con `@fastify/cors` y `delegator` (solo `/api/*` y orígenes de la lista, `exposedHeaders` `set-auth-token`/`content-disposition`); `isApiRequest` en `lib/http.ts`; el puente de auth no copia `access-control-*`; doc en `self-hosting.md` y `.env.example`.
- **Tests:** API 358, web 348, shared 119, e2e 6. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-auth-api.md`). En Gate 2 el humano pide el test del 429 con CORS (T22) y la línea de doc sobre qué orígenes dejar; segunda pasada APPROVED. Descartados: `Vary: Origin` para orígenes no listados y `set-auth-token` en la web (respuestas `private`, sin impacto). Pendientes: login sin cabecera `Origin` (HTTP nativo) no lo limita la lista, a tener en cuenta en #51; el comentario de `app.ts:92` sobre el orden CORS/rate limit ya no es necesario.
- **Gate 2:** merge aprobado.

## 2026-11-09 — #50 web-api-base-url

- **Rama:** `feat/web-api-base-url` (SDD, spec en `specs/web-api-base-url/`, 17 R / 17 T). Solo `apps/web`; sin cambios en API, BD, shared, Docker ni E2E.
- **Gate 1:** aprobado sin cambios: modo servidor = hay URL base guardada; URL y token en `localStorage` (`ikrive.serverUrl`, `ikrive.sessionToken`), costura única en `lib/server.ts` para que #51 pueda cambiar de almacén; cambiar de servidor borra el token; se guarda la cabecera `set-auth-token`; «Añadir al calendario» enlaza a la web del servidor; sin UI para fijar la URL (la pone #51).
- **Cambios:** `lib/server.ts` con `apiFetch` como única puerta a la API (mismo origen: `credentials: 'include'`; servidor: `<URL base>/api/…`, `credentials: 'omit'` y `Authorization: Bearer`); `api-client.ts` y `auth-client.ts` (`customFetchImpl` + `onSuccess` que guarda el token) por `apiFetch`; logout borra el token en `finally`; `ApiImage` y `lib/api-files.ts` (`useApiFileSrc`, `saveApiFile`, `openApiFile`) para fotos, miniaturas, visor, facturas, PDF y export en modo servidor; `openBlob` en `download.ts`; `common.fileError`.
- **Tests:** API 358, web 375, shared 119, e2e 6. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_web-api-base-url.md`). En Gate 2 el humano pide arreglar el placeholder `<div>` dentro de `<button>` (→ `<span class="block">`) y que `setServerUrl` guarde la URL sin query ni hash; segunda pasada APPROVED. Pendientes: la caché de ficheros no distingue servidores (pasa a un acceptance de #51); la descarga desde el visor no tiene test propio; en la WebView, `blob:` y pestañas nuevas necesitarán ayuda nativa en #51 (`lib/api-files.ts`).
- **Gate 2:** merge aprobado.

## 2026-11-09 — #51 mobile-shell-android

- **Rama:** `feat/mobile-shell-android` (SDD, spec en `specs/mobile-shell-android/`, 25 R / 18 T). `apps/web`, `apps/mobile` (nuevo), CI/release, Docker y docs; sin cambios en API, BD ni shared.
- **Gate 1:** aprobado con cambios: aviso al conectar a un servidor `http:` (R25); el job `android` de CI solo corre con cambios relevantes (`changes` con `dorny/paths-filter`); la descarga y apertura nativa de facturas, export y `.ics` pasa a #55 `mobile-native-files`. No se publica ningún tag con APK hasta tener #55.
- **Cambios:** build nativo de la web (`vite --mode native`, `VitePWA disable`, `dist-native`, `isNativeApp()`); rutas `/welcome` y `/server` con `checkServer` contra `/api/health` (inválida, no responde, no es Ikrive) y aviso `http:`; guards `requireServer`/`requireNative`; «Cambiar servidor» (`useChangeServer` con `queryClient.clear()`) en el login y en `RouteErrorScreen`; `apiFileKey` incluye el servidor; `Warning` movido a `components/`; `apps/mobile` con Capacitor 8 Android (origen `https://localhost`, `usesCleartextTraffic`, iconos, versionCode = major·10000 + minor·100 + patch); CI `changes` + `android` (APK debug como artefacto `ikrive-debug-apk`); release `android` (firma con `apksigner`, APK + `.sha256` a la release); Dockerfile copia `apps/mobile/package.json` (imagen 233,5 MB); `docs/mobile.md`.
- **Tests:** API 358, web 403, e2e 6, más los `node:test` de `apps/mobile`. `pnpm harness --full` en verde.
- **Revisión:** primera pasada CHANGES_REQUESTED (faltaban instrucciones de prueba en el móvil); segunda APPROVED. Prueba en el móvil con la APK de CI (PR #39) contra un servidor real: todo OK salvo «hola mundo» en `/server`, que daba «no responde» porque Chromium acepta `https://hola mundo`. `normalizeServerUrl` rechaza ahora espacios y hosts no válidos (DNS/IPv4/IPv6); tercera review APPROVED y nueva prueba en el móvil OK.
- **Pendientes:** sin tag hasta #55; `ci.yml` sin bloque `permissions`; `allowBackup="true"` (a `false` en #55); tests de ejemplo de la plantilla de Capacitor; `dorny/paths-filter` fijado por tag y no por SHA; el timeout de 10 s de `checkServer` sin test; `VALID_HOST` rechaza hostnames con `_`. En la prueba, `./data` propiedad de root hacía fallar el contenedor (`SQLITE_CANTOPEN`): candidato a mejora de docs o arranque.
- **Gate 2:** merge aprobado (PR #39, lo integra el humano en GitHub).

## 2026-11-09 — #56 ci-workflow-permissions

- **Rama:** `feat/ci-workflow-permissions` (`sdd: false`, sin spec ni Gate 1). Avisos del reviewer en Gate 2 de #51.
- **Cambios:** `ci.yml` con `permissions: contents: read` de nivel superior (`changes` mantiene su `pull-requests: read`; ningún otro job necesita más: artefactos y caché `gha` usan el token de runtime, `docker` no hace push); `dorny/paths-filter` fijado a `0e4a8c6effa4802afeda77dc8d303f8176d7dfad # v3.0.4` (mismo commit que `v3`); test `apps/mobile/test/ci-workflow.test.mjs`; `release-workflow.test.mjs` ya no espera `@v3`.
- **Tests:** API 358, web 403, más los `node:test` de `apps/mobile`. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_ci-workflow-permissions.md`). En Gate 2 el humano pide acotar el test del job `changes` a su propio bloque; segunda pasada APPROVED (8 mutaciones).
- **Pendientes:** `paths-filter` v4 y fijar el resto de acciones por SHA pasan a #58 `dependabot-actions` (Dependabot semanal y agrupado, solo `github-actions`), por delante de #55.
- **Gate 2:** merge aprobado.

## 2026-11-09 — #57 data-dir-not-writable

- **Rama:** `feat/data-dir-not-writable` (`sdd: false`, sin spec ni Gate 1). Detectado al probar #51 en el móvil (`./data` de root → `SQLITE_CANTOPEN` y reinicio en bucle).
- **Cambios:** `apps/api/src/lib/data-dir.ts` (`ensureWritableDataDir` crea la carpeta y escribe/borra una sonda; `dataDirErrorMessage`; `ensureWritableDataDirOrExit` escribe una línea en stderr y sale con 1), llamado en `server.ts` antes de `createDb`; `docs/self-hosting.md` con `mkdir data`, uid 1000, `sudo chown -R 1000:1000 data` y el mensaje literal del log (un test comprueba que coincide).
- **Tests:** API 368, web 403, más los `node:test` de `apps/mobile`. `pnpm harness --full` en verde; smoke de Docker OK y caso negativo probado con la imagen real (exit 1, una línea).
- **Revisión:** APPROVED a la primera (`progress/review_data-dir-not-writable.md`).
- **Pendientes:** `jobs/cli.ts` y `db/migrate.ts` sin la guarda (fuera de alcance); los tests de permisos se saltan como root (CI no corre como root).
- **Gate 2:** merge aprobado.

## 2026-11-10 — #58 dependabot-actions

- **Rama:** `feat/dependabot-actions` (`sdd: false`, sin spec ni Gate 1). Avisos del reviewer en Gate 2 de #56.
- **Cambios:** `.github/dependabot.yml` (solo `github-actions`, `/`, semanal, grupo `github-actions` con `'*'`); los 30 `uses:` de `ci.yml` y `release.yml` fijados por SHA de 40 hex con `# vX.Y.Z` (11 acciones, misma mayor: checkout/setup-node v4.4.0, setup-java v4.9.1, upload-artifact v4.6.2, pnpm/action-setup v4.3.0, setup-qemu v3.7.0, setup-buildx v3.12.0, build-push v6.19.2, login v3.7.0, metadata v5.10.0, paths-filter v3.0.4); test `apps/mobile/test/actions-pinning.test.mjs`.
- **Tests:** API 368, web 403, shared 119, e2e 6, mobile 22. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_dependabot-actions.md`); SHA verificados de forma independiente con `gh api`.
- **Pendientes:** el test solo valida el formato (no la correspondencia SHA↔tag) y no admite `uses:` entre comillas ni `docker://`.
- **Gate 2:** merge aprobado.

## 2026-11-10 — #55 mobile-native-files

- **Rama:** `feat/mobile-native-files` (SDD, spec en `specs/mobile-native-files/`, 16 R / 16 T). Solo `apps/web`, `apps/mobile` y docs; sin cambios en API, BD ni shared.
- **Gate 1:** aprobado con un cambio: T15 ya no pide al implementer probar en el móvil; genera la APK solo si hay SDK y deja una checklist manual para el humano.
- **Cambios:** `lib/native-files.ts` (Filesystem en `Directory.Cache` + Share para «descargar», FileOpener para «abrir»; `safeFileName`, `blobToBase64`, cancelar la hoja no es error), cargado con `import()` solo si `isNativeApp()`; `downloadBlob`/`openBlob` async; `openApiFile(url, fallbackName)`; toast `common.fileError` en el `.ics`; `files.shareTitle` en es/en; plugins `@capacitor/filesystem` 8.1.5, `@capacitor/share` 8.0.3, `@capacitor-community/file-opener` 8.0.1 (y `@capacitor/core` 8.6.0 en web) con las mismas versiones en web y mobile; `cap sync` de los `.gradle`; `docs/mobile.md` con sección «Ficheros».
- **Tests:** API 368, web 423, más los `node:test` de `apps/mobile`. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-native-files.md`). Lo nativo solo se ha probado con plugins simulados: APK local no generada (falta JDK 21); el humano pasa la checklist de `progress/impl_mobile-native-files.md` con el artefacto `ikrive-debug-apk` del PR (incluido un PDF con espacios/acentos en el nombre).
- **Pendientes:** #59 `native-open-pdf-label` (aria-label «pestaña nueva» en la app) y #60 `pwa-precache-skip-native` (chunks nativos en el precache de la PWA), añadidas al backlog.
- **Gate 2:** «merge» del humano → PR para probar la APK; lo integra el humano en GitHub.

## 2026-11-10 — #61 dependabot-major-updates

- **Rama:** `feat/dependabot-major-updates` (`sdd: false`, sin spec ni Gate 1). Detectado con el PR #43 de Dependabot (11 acciones con versión mayor en un solo PR; fallaba el test que exigía `paths-filter` v3). El humano cierra el #43.
- **Cambios:** `.github/dependabot.yml` con `update-types: [minor, patch]` en el grupo `github-actions` (las mayores salen en PRs individuales); `ci-workflow.test.mjs` y `release-workflow.test.mjs` aceptan cualquier mayor (SHA de 40 hex + `# vX.Y.Z`); test nuevo de la agrupación en `actions-pinning.test.mjs`; sección «PRs de Dependabot» en `CONTRIBUTING.md`.
- **Tests:** `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_dependabot-major-updates.md`). La nota corrige el acceptance: `docker` y `e2e` sí corren en los PR; lo que no corre es `release.yml` (login/metadata de Docker, GHCR, firma de la APK).
- **Pendientes:** `android` solo corre si el PR toca `ci.yml` (cubierto por la regla de la nota).
- **Gate 2:** merge aprobado (PR para que lo integre el humano).

## 2026-11-10 — #52 mobile-native-calendar-notifications

- **Rama:** `feat/mobile-native-calendar-notifications` (SDD, spec en `specs/mobile-native-calendar-notifications/`, 23 R / 20 T). Exploración previa en `progress/explore_mobile-native-calendar-notifications_{calendar,notifications}.md`. Solo `apps/web`, `apps/mobile` y docs; sin cambios en API, BD ni shared.
- **Gate 1:** aprobado sin cambios. La decisión a validar 3 (tocar la notificación abre el aviso) pasa al backlog como #62 `native-notification-open-link`.
- **Cambios:** `lib/native-calendar.ts` (`createEventWithPrompt` de `@ebarooni/capacitor-calendar` 8.10.0, intent `ACTION_INSERT` sin permisos, día completo de medianoche local a medianoche local); en la app el menú ofrece Google, Outlook y «Calendario del teléfono» (sin `.ics`). `lib/native-notifications.ts` (`@capacitor/local-notifications` 8.3.1, entrega inmediata con `isExactNotification: false`); deduplicación pura en `features/notifications/device-notifications.ts` (estado `{since, seen}` por usuario en `localStorage`, primer arranque sin notificar, id FNV-1a de 31 bits); `DeviceNotificationsSync` en `AppLayout` y tarjeta «Notificaciones del teléfono» en ajustes, ambos solo con `isNativeApp()`; permiso pedido una vez. Manifest sin `SCHEDULE_EXACT_ALARM` (`tools:node="remove"`); `cap sync` de los `.gradle`; `docs/mobile.md` con «Calendario y notificaciones» y la limitación «solo con la app abierta».
- **Tests:** API 368, web 449, shared 119, mobile 27, e2e 6. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-native-calendar-notifications.md`). APK local no generada (falta JDK 21): el humano pasa la checklist de `progress/impl_mobile-native-calendar-notifications.md` con el artefacto `ikrive-debug-apk` del PR (vigilar el evento de día completo en Google Calendar; plan B `endDate = startDate`).
- **Pendientes:** #62 `native-notification-open-link` y #63 `notifications-cache-per-user` (caché de avisos de otra cuenta tras caducar la sesión), añadidas al backlog. Sin test explícito de StrictMode.
- **Gate 2:** «merge» del humano → PR para probar la APK; lo integra el humano en GitHub.
- **Reapertura en Gate 2 (2026-11-11):** el punto 7 de la checklist falló (evento de día completo del 24 al 25 en Google Calendar, que trata `END_TIME` del intent como inclusivo). Plan B del diseño: `endDate = startDate` en `lib/native-calendar.ts`; R4, decisión 2 y riesgo actualizados; tests con zonas horarias, cambio de hora y fin de mes/año. Reviewer: APPROVED. Pendiente: repetir el punto 7 con la nueva APK del PR (y, si se puede, en otra app de calendario por si muestra duración cero).

## 2026-11-11 — #63 notifications-cache-per-user

- **Rama:** `feat/notifications-cache-per-user` (`sdd: false`, sin spec ni Gate 1). Aviso 2 del reviewer en Gate 2 de #52.
- **Cambios:** `features/auth/start-session.ts` (`startSession(queryClient)`: `queryClient.clear()` + `fetchQuery(meQuery)`), usado tras el sign-in (`routes/login.tsx`) y el sign-up (`routes/register.tsx`). Vacía toda la caché de datos de usuario (avisos, vehículos, ajustes…), igual que `useLogout` y `useChangeServer`.
- **Tests:** test nuevo en `login-page.test.tsx` (sesión de Ana caducada sin `useLogout`, entra Berta en la app nativa: ni su vehículo ni su aviso, `showNotifications` y el corte `deviceNotifications.u2` solo con datos de Berta); falla sin el arreglo. Web 450, API 368. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_notifications-cache-per-user.md`). Avisos no bloqueantes: el registro no tiene test propio; la campana se cubre de forma indirecta (comparte `notificationsQuery`).
- **Pendientes:** fuera de alcance, en la web con varias pestañas un cambio de cuenta en otra pestaña no vacía la caché de la abierta (no afecta a la app nativa).
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub.

## 2026-11-11 — #59 native-open-pdf-label

- **Rama:** `feat/native-open-pdf-label` (`sdd: false`, sin spec ni Gate 1). Aviso del reviewer en Gate 2 de #55.
- **Cambios:** `maintenance-attachments.tsx` usa `maintenance.attachments.openPdfNative` («Abrir «{{name}}» con el visor del sistema» / "Open “{{name}}” with the system viewer") cuando `isNativeApp()`; en la web sigue `openPdf` («en una pestaña nueva»). Era la única etiqueta que mencionaba una pestaña nueva.
- **Tests:** los tests nativos de `maintenance-attachments.test.tsx` buscan la etiqueta nueva y comprueban que no hay botón con «pestaña nueva»; los web siguen exigiendo «pestaña nueva». Web 450, API 368. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_native-open-pdf-label.md`). Aviso no bloqueante: la comprobación negativa solo mira `button` (en nativo siempre es botón).
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub.

## 2026-11-11 — #60 pwa-precache-skip-native

- **Rama:** `feat/pwa-precache-skip-native` (`sdd: false`, sin spec ni Gate 1). Aviso del reviewer en Gate 2 de #55; el humano amplía el alcance a todo el código exclusivo de la app (`native-calendar` y `native-notifications` de #52).
- **Cambios:** `features/pwa/config.ts` con `NATIVE_CHUNKS_DIR = 'assets/native/'`, `nativeChunkFileNames` (un chunk va a `assets/native/` solo si todos sus módulos son `lib/native-{files,calendar,notifications}.ts` o paquetes `@capacitor`, `@capacitor-community` y `@ebarooni`) y `globIgnores: ['assets/native/**']`; `vite.config.ts` aplica `chunkFileNames` solo fuera de `--mode native`. Carpeta en vez de prefijo de nombre (ningún chunk propio puede coincidir).
- **Verificación:** 8 chunks (~36 kB) en `assets/native/`; precache de 94 a 86 entradas (1823 → 1788 KiB); build nativo idéntico (`diff -r`). Web 454, API 368. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_pwa-precache-skip-native.md`), con el build reproducido.
- **Pendientes:** #64 `native-chunks-guard` (test que detecte módulos nativos no listados y regla «la web no importa Capacitor de forma estática»), añadida al backlog.
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub.

## 2026-11-11 — #64 native-chunks-guard

- **Rama:** `feat/native-chunks-guard` (`sdd: false`, sin spec ni Gate 1). Avisos 2 y 3 del reviewer en Gate 2 de #60.
- **Cambios:** `features/pwa/native-only.test.ts` (nuevo): descubre `src/lib/native-*.ts` y las `dependencies` de `apps/mobile/package.json` (salvo `@capacitor/android` y `@capacitor/cli`) y exige que `nativeChunkFileNames` las mande a `assets/native/`; guard que falla si la web importa Capacitor o `lib/native-*` de forma estática (regex sobre `src`, con test propio del extractor). JSDoc de `NATIVE_ONLY_MODULES` y dos puntos en `CONTRIBUTING.md` § Web con la regla, el motivo y qué hacer al añadir un módulo nativo.
- **Tests:** web 459, API 368. El reviewer reprodujo 8 mutaciones (7 detectadas; la de subcarpetas de `lib/native-*` no, aceptable). `pnpm harness --full` en verde.
- **Revisión:** APPROVED (`progress/review_native-chunks-guard.md`). En Gate 2 el humano pidió arreglar los avisos 1 (JSDoc de `packageModuleId` con una ruta de ejemplo incorrecta) y 2 (frase larga en CONTRIBUTING); reviewer: APPROVED.
- **Pendientes:** las dependencias transitivas de los plugins no se recorren (el fallo sería benigno: el chunk se precachearía).
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub.

## 2026-11-12 — #62 native-notification-open-link

- **Rama:** `feat/native-notification-open-link` (`sdd: false`, sin spec ni Gate 1). Decisión a validar 3 de #52.
- **Cambios:** las notificaciones locales llevan `extra` `{ userId, notificationId, link }` (`notificationTapData`/`parseNotificationTapData` en `device-notifications.ts`); `onNotificationTap` en `lib/native-notifications.ts` sobre `localNotificationActionPerformed` (`actionId: 'tap'`); `NotificationTapHandler` montado en `__root.tsx` solo si `isNativeApp()` (carga el módulo nativo con `import()`): comprueba `me`, marca leído y navega al link interno. Sin sesión, otra cuenta, PATCH fallido (401/404) o link no interno → se queda en la pantalla por defecto. Se monta en la raíz y no en `_app` para que el toque retenido (`retainUntilConsumed`) se consuma también en login y no salte tras iniciar sesión. `docs/mobile.md` actualizado.
- **Tests:** `notification-tap-handler.test.tsx` (nuevo) con el módulo nativo mockeado; `native-notifications.test.ts` con el plugin mockeado; ida y vuelta del `extra`. Web 469, API 368. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_native-notification-open-link.md`). Avisos no bloqueantes: falta prueba en dispositivo (checklist de 4 pasos en `progress/impl_native-notification-open-link.md`); en arranque en frío el `navigate` compite con la navegación inicial; las notificaciones de versiones anteriores no llevan `extra`.
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub. El humano probará la APK tras el merge.

## 2026-11-12 — #53 web-data-layer

- **Rama:** `feat/web-data-layer`. Etapa 2 de la fase 8. Antes del spec, el humano decidió el modo local sin servidor (recordatorios al abrir la app, enlaces públicos ocultos, sin paso servidor → teléfono); queda en `docs/PLAN.md`. Exploración en `progress/explore_web-data-layer_{web,rules}.md`.
- **Cambios:** reglas puras en `packages/shared` (`dates`, `odometer-writes`, `vehicles`, `reminders` nuevos; `editedFuelPrices`, `scheduleLastDoneUpdate`, `scheduleDefaults`, `hasIntervalAfterUpdate`) que usan la API y los jobs; se borra `apps/api/src/lib/dates.ts`. En la web, interfaz `DataSource` (`lib/data-source/`) con `httpDataSource`; los 13 `queries.ts`, `client-config.ts` y `api-files.ts` pasan por `dataSource()` con las mismas keys e invalidaciones. Auth, cambio de servidor y el export (`EXPORT_URL`) quedan fuera hasta #54. `CONTRIBUTING.md` § Web documenta la regla.
- **Tests:** shared 165, web 478, API 368 (los tests de la API solo cambian imports). `no-direct-api.test.ts` impide que un `queries.ts` importe el cliente de la API. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_web-data-layer.md`). Avisos: una consulta extra de lecturas al guardar un mantenimiento sin km; los jobs re-exportan funciones de shared para no tocar sus tests; un fallo intermitente sin identificar en una pasada de `pnpm test`.
- **Gate 2:** «merge» del humano → PR; lo integra el humano en GitHub. Sin prueba de la APK antes del merge (checklist de regresión dada en la sesión).

## 2026-11-12 — #54 mobile-local-core

- **Rama:** `feat/mobile-local-core`. Etapa 2 de la fase 8. La antigua #54 `mobile-local-mode` se partió en #54 y #65–#68 (ficheros, export, recordatorios, PDF). Exploración en `progress/explore_mobile-local-mode_{data-source,mobile,export}.md`. Decisiones de Gate 1: `@capacitor-community/sqlite` 8.1.1, esquema compartido en `packages/db`, usuario local sintético; además, ajustes de recordatorios ocultos en local, checklist del dispositivo para el humano y job android de CI con `packages/db/**`.
- **Cambios:** `packages/db` con el esquema y las migraciones de la API (`git mv`, «No schema changes»); la API re-exporta `@ikrive/db/schema`. En la web, `DataSource` local sobre `drizzle-orm/sqlite-proxy` (`lib/data-source/local/`: migraciones empaquetadas con Vite, cola serial, problems, dominios que replican la orquestación de la API con las reglas de shared, 501 para lo no soportado) y `lib/native-sqlite.ts`; modo en `ikrive.mode` (`lib/app-mode.ts`, `features/mobile/local-mode.ts`), tarjeta «En este teléfono» activa, «Cambiar de modo», secciones ocultas en local.
- **Tests:** shared 165, db 3, API 368, web 517. Base SQLite en memoria (better-sqlite3) tras el mismo callback del proxy; plugin simulado. `pnpm harness --full` en verde.
- **Revisión:** CHANGES_REQUESTED (tests de modo local inestables bajo carga por el `import()` del módulo local; activación huérfana entre tests) → arreglado (precarga en `beforeAll`, guarda de activación, `MIGRATIONS_FOLDER` válido en Windows) → APPROVED (`progress/review_mobile-local-core.md`).
- **Prueba en dispositivo:** con la APK del PR #58 falló crear vehículo sin feedback (`reading 'id'`): el plugin emula `RETURNING` en `run(…, 'all')` releyendo por `rowid` desde el `last_insert_rowid()` previo de la conexión (de otra tabla) → vacío. Reabierta: las sentencias con `RETURNING` van por `query()` (SQLCipher 4.17, nativo); los fallos al guardar vehículo, acciones del vehículo y ajustes muestran «Algo ha ido mal». Reviewer APPROVED (3ª revisión); web 520. Segunda pasada del humano (2026-11-13): checklist 1–10 en verde (el paso 6 de la checklist tenía mal el caso de rechazo; la regla de `findOdometerConflict` era correcta).
- **Pendientes:** `packages/shared` fuera del filtro android de CI → #69. README (hoja de ruta) al publicar.
- **Gate 2:** «merge» del humano → PR #58; lo integra el humano en GitHub tras la checklist.

## 2026-11-13 — #69 ci-android-shared-paths

- **Rama:** `feat/ci-android-shared-paths` (`sdd: false`, sin spec ni Gate 1). Pendiente de #54. La feature no tenía `sdd` ni `acceptance`; el leader los añadió.
- **Cambios:** `'packages/shared/**'` en el filtro `android` del job `changes` de `.github/workflows/ci.yml`. El cierre transitivo de la APK (`apps/mobile`, `apps/web`, `packages/db`, `packages/shared`) queda cubierto.
- **Tests:** sin test automatizado (configuración de CI); YAML validado. `pnpm harness --full` en verde (web 520, API 368).
- **Revisión:** APPROVED a la primera (`progress/review_ci-android-shared-paths.md`). Avisos (ficheros raíz del build sin vigilar; usar `packages/**`) → #70 `ci-android-root-paths`.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-13 — #70 ci-android-root-paths

- **Rama:** `feat/ci-android-root-paths` (`sdd: false`, sin spec ni Gate 1). Avisos del reviewer en Gate 2 de #69.
- **Cambios:** el filtro `android` del job `changes` de `.github/workflows/ci.yml` vigila `packages/**` (en vez de enumerar paquetes) y los ficheros raíz del build: `.nvmrc`, `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`. Descartados con justificación en `progress/impl_ci-android-root-paths.md`: `biome.json`, `lefthook.yml`, `.editorconfig`, `.env*`, Docker, `scripts/`, `e2e/` (sus dependencias ya llegan por `pnpm-lock.yaml`).
- **Tests:** `apps/mobile/test/release-workflow.test.mjs` exige las rutas nuevas y prohíbe enumerar `packages/<nombre>/**`. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_ci-android-root-paths.md`). Avisos: el test no detecta rutas sobrantes; `e2e/` fuera a propósito.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-16 — #65 mobile-local-files

- **Rama:** `feat/mobile-local-files`. Etapa 2 de la fase 8 (parte 2 de 5). Sin `Explore` nuevos: se reutilizaron `progress/explore_mobile-local-mode_*.md`. Gate 1 aprobada sin cambios; la decisión a validar 1 (AVIF anunciado pero rechazado por la API) → #71 `api-photo-avif`.
- **Cambios:** `detectAttachmentType`, `sanitizeFileName` y `detectPhotoFormat` en `packages/shared/src/domain/files.ts`; la API los importa y se borra `apps/api/src/lib/file-type.ts`. La DataSource local recibe `LocalDeps` (`LocalFileStore` + `LocalImages`): adjuntos, foto (orientada, ≤ 1600 px, WebP), miniatura al vuelo y `files.get` con URLs `local://`; borrado en cascada de ficheros tras la transacción. Adaptadores del dispositivo: `lib/native-storage.ts` (`@capacitor/filesystem`, `Directory.Data/uploads/`, native-only) y `local/canvas-images.ts` (`createImageBitmap` + canvas). `PhotoPicker`, `AttachmentPicker` y facturas visibles en local. Se commitea también el `cap sync` pendiente del plugin de SQLite en los gradle de `apps/mobile/android`.
- **Tests:** shared 169, db 3, API 368 (sin cambiar aserciones), web 542, mobile 27. Almacén en memoria y procesador de imágenes falso; plugin simulado. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-files.md`). Avisos: checklist del dispositivo; `files.get` sin 404 si falta el fichero → #72 `local-missing-file-404`.
- **Prueba en dispositivo:** checklist en verde en un móvil físico con la APK debug compilada en local (JDK 21). El punto 4 (imagen no admitida) no se puede reproducir con el selector de fotos de Android; cubierto por tests. Detectado al probar: no se puede hacer una foto con la cámara → #73 `camera-capture`; el botón atrás de Android cierra la app → #74 `android-back-button`.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-16 — #72 local-missing-file-404

- **Rama:** `feat/local-missing-file-404` (`sdd: false`, sin spec ni Gate 1). Aviso 2 del reviewer en Gate 2 de #65; se adelanta a #66 para que el export sepa tratar un fichero que falta.
- **Cambios:** `MissingFileError` en `local/files.ts`; `read` la lanza en `native-storage.ts` (mensaje «does not exist» del plugin) y en el almacén en memoria; `files.get` la traduce a Problem 404 `File not found` para foto, original y miniatura. El resto de errores del almacén se relanza tal cual.
- **Tests:** `local-files.test.ts` (fila presente sin fichero → 404 en las tres URLs; otros errores se relanzan) y `native-storage.test.ts`. Web 544, API 368. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_local-missing-file-404.md`); verificó en el plugin 8.1.5 que Android devuelve `OS-PLUG-FILE-0008` «… does not exist.». Aviso: el test simula el texto de la implementación web del plugin, no el de Android.
- **Prueba en dispositivo:** APK debug recompilada en local; con `adb` se borraron la foto y un JPG dejando sus filas: foto y miniatura no cargan sin romper la pantalla, el visor muestra su error, el PDF de control se abre y borrar el JPG funciona.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-16 — #66 mobile-local-export

- **Rama:** `feat/mobile-local-export`. Etapa 2 de la fase 8 (parte 3 de 5). Dos `Explore` (`progress/explore_mobile-local-export_{api-export,web-local}.md`). Gate 1 aprobada sin cambios; el riesgo de memoria del export local → #75 `mobile-local-export-streaming`.
- **Cambios:** `buildDataExport` (mapeo filas → `data.json`, tipos de entrada estructurales para no importar `@ikrive/db`) en `packages/shared/src/domain/data-export-builder.ts`; la API lo usa y sigue sirviendo el zip con `yazl` en streaming. Escritor de zip isomórfico `createDataExportZip` sobre `fflate` en el subpath `@ikrive/shared/data-export-zip` (solo entra en el chunk perezoso del modo local). `dataPortability.export()` en la DataSource HTTP y local (`local/data-export.ts`: filas en la cola serie, ficheros fuera; `MissingFileError` → se omite, otro error → 500). La tarjeta «Tus datos» se muestra en modo local solo con export, con «Preparando…» y toast de error.
- **Tests:** test cruzado en `apps/api/test/data-import.test.ts` › `client-built zip` (zip del escritor compartido validado con `dataExportSchema` e importado con 201 en otra cuenta; mismo documento que `GET /api/me/export`). Shared 177, db 3, API 370 (sin cambiar aserciones de export), web 554, mobile 27. `pnpm harness --full` en verde; docker build + smoke OK.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-export.md`). Avisos: `finish()` devuelve `Uint8Array<ArrayBuffer>[]`; sin capturas del modo local; comillas angulares en `en.json`.
- **Gate 2:** cambio pedido: comillas inglesas en `localExportHint` de `en.json`; re-review APPROVED. Otras comillas angulares antiguas en `en.json` → #76 `en-angle-quotes`.
- **Prueba en dispositivo:** APK debug compilada en local (JDK 21) e instalada con `adb`; checklist en verde (tarjeta sin import, «Preparando…», hoja de compartir con `ikrive-export-<hoy>.zip`, zip importado en el servidor con vehículo, historial, factura y foto).
- **Gate 2:** «merge» del humano → PR.

## 2026-11-16 — #74 android-back-button

- **Rama:** `feat/android-back-button`. Fase 8. Sin `Explore`. Gate 1: cambio pedido, `/login` también es pantalla raíz (para que tras «Cerrar sesión» atrás no recorra la sesión anterior; `replace` al cerrar sesión no bastaría); `ServerLink` ya ofrece «Cambiar servidor» en el login nativo.
- **Cambios:** `@capacitor/app` 8.1.2 en web y mobile (`cap sync android`). `lib/native-back-button.ts` (`onBackButton`, `minimizeApp`; native-only, en `NATIVE_ONLY_MODULES`). `features/mobile/back-button.ts`: `closeTopLayer` envía un `keydown` Escape sintético y Radix cierra la capa más alta (el retorno de `dispatchEvent` dice si había capa, sin registro propio); `resolveBack` decide capa → atrás en el router (fuera de `/`, `/welcome`, `/login` y con historial) → `minimizeApp`. `BackButtonHandler` montado en `__root.tsx` con `isNativeApp()`.
- **Tests:** unitarios de la lógica y del módulo nativo; test de componente con `Dialog`/`DropdownMenu` reales y plugin simulado (12 casos, incluido modo local y web sin cargar el módulo). Web 575, API 370. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_android-back-button.md`). Avisos: el test de R8 depende de ejecutarse primero en su archivo; `docker build` no comprobado en local; un listener de Escape no-Radix con `preventDefault` consumiría atrás.
- **Prueba en dispositivo:** APK debug (JDK 21) instalada con `adb`; checklist manual OK, «mucho mejor la experiencia de uso».
- **Gate 2:** «merge» del humano → PR.

## 2026-11-16 — #76 en-angle-quotes

- **Rama:** `feat/en-angle-quotes`. `sdd: false` (sin spec ni Gate 1). Se adelanta a #67 para que el test proteja sus textos nuevos en inglés.
- **Cambios:** `settings.odometerReminderWeekdayInfo` en `en.json` usa `"Don't remind me"` en vez de comillas angulares; `es.json` sin cambios.
- **Tests:** `locales.test.ts` › `en uses English quotation marks, not Spanish angle quotes` (falla con el texto anterior). Web 576. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_en-angle-quotes.md`), sin avisos.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-17 — #67 mobile-local-reminders

- **Rama:** `feat/mobile-local-reminders`. Etapa 2 de la fase 8 (parte 4 de 5). Dos `Explore` (`progress/explore_mobile-local-reminders_{server,web-local}.md`). Gate 1 aprobada sin cambios; «Añadir al calendario» en local → #77 `local-calendar-link`.
- **Cambios:** `local/notifications.ts`: `list()` genera antes de leer (en la misma operación de la cola serie) los recordatorios de planes y el aviso de km con las funciones puras de shared y los ajustes del usuario local (`reminderHour`, `odometerReminderWeekday`, `timezone`); `onConflictDoNothing` sobre `dedupeKey`; `markRead`/`markAllRead`. Disparadores: arranque (campana), `resume` de `@capacitor/app` (`lib/native-app-state.ts`, native-only, `LocalRemindersRefresh` invalida la bandeja) y el `refetchInterval` de 60 s. En local: campana, `DeviceNotificationsSync`, tarjeta «Notificaciones del teléfono», día/hora del aviso en Ajustes con ayuda propia; el toque espera a `activateLocalDataSource()` (arranque en frío).
- **Tests:** `local-notifications.test.ts`, `local-reminders-refresh.test.tsx`, `native-app-state.test.ts`, `local-mode.test.tsx` (sustituye a los de ocultar). Web 601, API 370. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-reminders.md`); desviaciones aceptadas: test del toque en frío desde `/welcome`, permiso pedido también en local.
- **Prueba en dispositivo:** APK debug instalada con `adb` y datos de prueba sembrados en la SQLite del móvil (copia de seguridad previa). Todo OK salvo el aviso de km: `max("odometer_readings"."date")` sin alias no lo lee el plugin Android (`Couldn't read row 0 column -1`) y rompía todo `list()` en el día/hora del aviso (diagnosticado vía CDP en la WebView). Arreglo: alias + guarda en `test/memory-sqlite.ts` que rechaza columnas con `.` como el plugin; re-review APPROVED; aviso de km verificado en el móvil.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-17 — #68 mobile-local-sale-report

- **Rama:** `feat/mobile-local-sale-report`. Etapa 2 de la fase 8 (parte 5 de 5). Dos `Explore` (`progress/explore_mobile-local-sale-report_{api-pdf,web-local}.md`). Gate 1 con dos cambios propuestos por el leader y aceptados: presupuesto de anexos local de 25 MB (memoria del WebView) y verificación Docker obligatoria (R22/T18).
- **Cambios:** maquetación, render (`pdf().toBlob()`), anexos y bucle de omisión (`unreadable`/`size_limit`) movidos de la API a `@ikrive/shared/sale-report-pdf` (entry point aparte; react-pdf, pdf-lib y react como dependencias de shared). La API delega en `generateSaleReportPdf` (fuentes por ruta, `sharp`). En local, `saleReport.download` carga el chunk con `import()` (`assets/native/`, 1,6 MB / 617 KB gzip, fuera del precache), fuentes `.woff` de `@fontsource` con `?url` e imágenes con canvas (`toAnnexImage`). Diálogo visible en local sin «Compartir con un enlace» (`reportShares` sigue en 501).
- **Tests:** `annexes.test.ts` (shared), `local-sale-report.test.ts`, `canvas-images.test.ts`, `native-only.test.ts`, `local-mode.test.tsx` y un test cruzado API ↔ local sobre el snapshot `packages/shared/src/sale-report-pdf/__snapshots__/cross-report.txt`. Shared 183, web 620, API 371. `pnpm harness --full` en verde; `docker build` + `docker/smoke.mjs` OK.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-sale-report.md`); avisos no bloqueantes: render en el hilo principal, `registerReportFonts` global por proceso, import relativo en `tsup.config.ts`.
- **Prueba en dispositivo:** APK debug (JDK 21) instalada con `adb`; dos vehículos sembrados en la SQLite del móvil (PDF multipágina, JPEG con EXIF 6, PNG apaisado, factura excluida, PDF corrupto y 3 × 10 MB para el límite) con copia de seguridad previa. Checklist de 11 pasos OK.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-17 — #78 release-v0-2-0

- **Rama:** `feat/release-v0-2-0` (`sdd: false`). Release de todo lo integrado desde v0.1.0, sobre todo la app Android en sus dos modos (etapa 2 de la fase 8 completa con #68).
- **Cambios:** `CHANGELOG.md` `[0.2.0] - 2026-11-17` (Added/Changed/Fixed, enlaces de comparación), `0.2.0` en los 7 `package.json`, `docs/mobile.md` y README al día con lo que ya hace el modo local, `*.jks.b64` en `.gitignore` (el keystore del humano estaba en la raíz del repo).
- **Revisión:** APPROVED en la tercera ronda (`progress/review_release-v0-2-0.md`). Ronda 1: guía y README presentaban como futuro el export y el PDF locales. Ronda 2: error del leader al trasladar un aviso del reviewer sin comprobarlo («Añadir al calendario» sí existe en local; solo falta el enlace, #77).
- **Secretos:** el repo no tenía ninguno; el humano configuró los cuatro `ANDROID_*` (PKCS12, misma contraseña para almacén y clave). Se decide mantener `allowBackup="true"`.
- **Gate 2:** «merge» del humano → PR. El tag `v0.2.0` se sube después, con confirmación explícita.

## 2026-11-18 — #73 camera-capture

- **Rama:** `feat/camera-capture`. Fase 8. Sin `Explore`; el `spec-author` verificó el comportamiento de `BridgeWebChromeClient` en `@capacitor/android` 8.6.0 (cámara solo con `capture` y `accept` que contiene `image/*`; pide `CAMERA` él solo; `<queries>` de `IMAGE_CAPTURE` necesario con targetSdk 36). Gate 1 aprobada sin cambios; las fotos que Capacitor deja en `Pictures` → #79 `camera-photo-cleanup`.
- **Cambios:** manifest con `CAMERA` y `<queries>`; plugin propio `CameraPermission` (solo `checkPermissions`) registrado en `MainActivity`. Web: `useCanCapture` (`isNativeApp() || (pointer: coarse)`), `CameraCaptureButton` (input `capture="environment"`, aviso de permiso en `cancel` si no está concedido, `lib/native-camera.ts` en `assets/native/`), «Hacer foto» / «Elegir de la galería» en `PhotoPicker` y «Hacer foto» en `AttachmentPicker` por el mismo `onFiles`. Textos en es/en y viñeta «Cámara» en `docs/mobile.md`.
- **Tests:** `photo-picker.test.tsx` (nuevo), `native-camera.test.ts`, `use-can-capture.test.tsx`, `maintenance-attachments`, `maintenance-form`, `local-mode`, `native-only`, config/docs de mobile. Web 643, API 371. `pnpm harness --full` en verde.
- **Implementación:** la primera ejecución del implementer la cortó el sistema (auto mode sin veredicto) a mitad de T7; se reanudó sin problemas.
- **Revisión:** CHANGES_REQUESTED en la ronda 1 solo por T15 sin marcar; APPROVED en la ronda 2 (`progress/review_camera-capture.md`).
- **Prueba en dispositivo:** APK debug (JDK 21) instalada con `adb`; checklist completa OK (concedido en servidor y local, cancelar, denegar, «no volver a preguntar», activar en Ajustes; permiso revocado con `pm revoke` + `clear-permission-flags` para repetir).
- **Gate 2:** «merge» del humano → PR.

## 2026-11-18 — #75 mobile-local-export-streaming

- **Rama:** `feat/mobile-local-export-streaming`. Fase 8. Dos `Explore` (`progress/explore_mobile-local-export-streaming_{pipeline,native-fs}.md`). Gate 1 aprobada con un cambio propuesto por el leader: R15, cerrar la hoja de compartir no borra el fichero (Android da «Share canceled» con destinos translúcidos como Quick Share que siguen leyéndolo; `SharePlugin.java`, flag `stopped`).
- **Cambios:** `streamDataExportZip(onChunk)` en `@ikrive/shared/data-export-zip` (`createDataExportZip` pasa a ser su envoltorio, sin cambios para la API). En local, `export()` usa un `LocalExportSink` inyectado por `LocalDeps` con cola `pending` y contrapresión (no se lee el siguiente fichero hasta escribir los trozos pendientes); `openMemoryExportSink` en la web/tests. En el dispositivo, `lib/native-export.ts` (native-only): `rmdir` de `Cache/exports/`, `appendFile` en porciones de 512 KiB, `DeviceFile` compartido desde su `file://`; se borra si falla el export o `Share` (no al cancelar). `saveExportedFile` en `download.ts`; `bytesToBase64` extraído de `native-files.ts`. Sin textos nuevos.
- **Tests:** `measuring-export-sink.ts` (bytes leídos − escritos ≤ un fichero), `native-export.test.ts` (disco simulado), `local-export`, `download`, `local-mode`, `data-export-zip`, `data-import` (API). Web 661, API 371, shared 185. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-export-streaming.md`); avisos: detección de writes sin `await` depende del orden de microtareas, error de preparación de `exports/` no es Problem.
- **Prueba en dispositivo:** APK debug con `adb` (HONOR, modo local), copia de seguridad previa en `~/ikrive-backups/2026-11-18-pre-75/`, 28 PDF sembrados (442 MB). Dos exports OK (~5 min cada uno), zip de 496 MB con 38/38 sha256 correctos, importado con 201 en una API local. Memoria: app ≤ 405 MB; renderer del WebView en diente de sierra hasta ~1,07 GB sin crecer entre exports. Datos restaurados (sha256 idéntico).
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #71 api-photo-avif

- **Rama:** `feat/api-photo-avif` (`sdd: false`). Detectado al redactar #65: la API anunciaba AVIF pero lo rechazaba (`sharp` lo informa como `heif`).
- **Cambios:** el `sharp` empaquetado (0.35.5, libheif + aom, sin HEVC) decodifica AVIF, así que se acepta. `isSupportedPhoto` en `apps/api/src/lib/images.ts` admite `heif` solo con compresión `av1` (HEIC sigue en 400). Texto del 400 compartido en `UNSUPPORTED_PHOTO_MESSAGE` (`packages/shared/src/domain/files.ts`), usado por la API y el modo local; `detectPhotoFormat` detecta AVIF por las marcas de `ftyp`, así que el modo local también lo acepta.
- **Tests:** API con un AVIF generado con `sharp` (→ WebP) y HEIC sintético (AVIF reetiquetado) → 400; unit test de `isSupportedPhoto` con `hevc`; shared y web local. API 373, web 662. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_api-photo-avif.md`); avisos: HEIC end-to-end sintético (no hay codificador HEVC), `isAvif` no trata cajas `ftyp` con tamaño 0/1.
- **Spec de #65:** a petición del humano, notas en `specs/mobile-local-files/` (requirements R11, design decisión 1 y fuera de alcance, tasks T2) que remiten a #71.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #77 local-calendar-link

- **Rama:** `feat/local-calendar-link` (`sdd: false`). Detectado al especificar #67: en modo local, «Añadir al calendario» metía en la descripción «Ficha del vehículo» con una URL a `https://localhost/vehicles/<id>`.
- **Cambios:** `scheduleCalendarEvent` (`packages/shared/src/domain/calendar.ts`) acepta `baseUrl: null`: sin la línea ni `url`, y `toICalendar` no escribe `URL:`. Con cadena, el evento no cambia (la API sigue pasando `BASE_URL`, el feed no cambia). `add-to-calendar.tsx` pasa `null` cuando `isLocalMode()`; Google y Outlook también pierden el enlace en local.
- **Tests:** shared (evento e iCal sin URL), web (dos casos en modo local: enlaces Google/Outlook y calendario del teléfono). Web 664. `pnpm harness --full` en verde (un fallo intermitente en web al cerrar, no reproducido en dos ejecuciones más).
- **Revisión:** APPROVED a la primera (`progress/review_local-calendar-link.md`); avisos: el «iCal descargado» del acceptance no existe en modo local (solo se prueba en shared), tests de local solo en `es`.
- **Specs:** notas en `specs/mobile-local-core/design.md` (riesgos) y `specs/mobile-local-reminders/design.md` (decisión 5) que remiten a #77.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #79 camera-photo-cleanup

- **Rama:** `feat/camera-photo-cleanup` (`sdd: false`). Riesgo aceptado en Gate 1 de #73: Capacitor (`BridgeWebChromeClient`, `@capacitor/android` 8.6.0) deja cada foto de `capture` como `JPEG_<yyyyMMdd_HHmmss>_<n>.jpg` en `getExternalFilesDir(PICTURES)` y no la borra.
- **Enfoque:** barrido al arrancar la app nativa (servidor y local). El `File` que recibe la página es un `content://` sobre ese fichero, así que no se borra nunca con la app abierta: una subida fallida conserva su foto hasta el siguiente arranque. Descartado borrar al volver a la app (volver de la cámara también cuenta) y tras cada subida (todos los caminos de subida).
- **Cambios:** `removeCameraPhotos(startedAt)` en `lib/native-camera.ts` con `@capacitor/filesystem` (`Directory.External` + `Pictures`, sin permisos, sin Java nuevo); solo nombres de Capacitor; tolerante a fallos. `features/mobile/camera-photo-cleanup.ts` llamado desde `main.tsx` (en la web no carga nada). `docs/mobile.md` («Cámara»).
- **Gate 2, ronda 2 (a petición del humano):** solo se borran fotos con `mtime` (ms, `File.lastModified()`) > 0 y anterior al inicio del segundo del arranque; sin `mtime` utilizable se conservan. Cierra la carrera de una foto hecha mientras corre el barrido.
- **Tests:** `native-camera.test.ts` (+7, frontera del `mtime`), `camera-photo-cleanup.test.ts` (3, incluido que en la web no hace nada), `apps/mobile/test/docs.test.mjs`. Web 674, mobile 30. `pnpm harness --full` en verde.
- **Revisión:** APPROVED en ambas rondas (`progress/review_camera-photo-cleanup.md`).
- **Prueba en dispositivo:** APK debug (JDK 21) con `adb install -r` en el HONOR. Checklist OK: 6 fotos antiguas borradas al abrir; servidor y local (`Pictures` vacía tras reiniciar, foto y factura intactas en servidor y en `files/uploads`); alta con factura en modo avión → «Algo ha ido mal», foto conservada con la app abierta y subida al reintentar «Guardar»; `otro.jpg` y un `JPEG_*` con `mtime` futuro conservados, uno de justo antes del arranque borrado; sin carpeta arranca sin errores; web sin cambios.
- **Detectado al probar:** iAware (`LowMemQuick`) mata la app con SIGKILL cuando la cámara arranca en frío y se pierde la foto (3 veces) → #81 `camera-process-restore`. El diálogo de eliminar factura se desborda con nombres largos → #82 `dialog-long-names`.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #81 camera-process-restore

- **Rama:** `feat/camera-process-restore` (`sdd: true`). Spec en `specs/camera-process-restore/` (15 requirements, 18 tasks); exploración en `progress/explore_camera-process-restore_{web,native}.md`.
- **Enfoque:** sin `@capacitor/camera` ni Java nuevo (`appRestoredResult` no recupera el `<input capture>`). Al pulsar «Hacer foto» se guarda un marcador `{ target, mode, openedAt }` en `Directory.Data/camera/pending-capture.json`; tras la muerte del proceso, `CameraRestoreHandler` (en `/_app`, solo nativo, una vez por proceso) lee la foto de `Pictures/` (`mtime ≥ floor(openedAt)`, tamaño > 0), navega al destino y la pasa por el `onFile`/`onFiles` de siempre. Destinos: foto del vehículo, facturas de un registro y formulario de alta (con sus campos; las otras facturas pendientes se pierden con aviso). Fallo → toast `camera.restoreFailed`. La limpieza de #79 corta en `min(startedAt, openedAt)`. Reducir memoria, fuera de alcance.
- **Gate 1:** cambio del humano: el marcador se escribe sin `await` y `input.click()` es síncrono en el mismo gesto (activación de usuario). El implementer añadió una cola para que `cancel`/`change` no borren el marcador antes de escribirlo.
- **Tests:** `native-camera`, `camera-capture-button` (nuevo), `camera-photo-cleanup`, `camera-restore-handler` (nuevo: 3 destinos, fallos, una vez por proceso), `local-mode` (foto y alta en local), docs de mobile. Web 702, mobile 31. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_camera-process-restore.md`); avisos: sin toast si falla `navigate`, ningún test con escritura lenta del marcador, lectura fallida del marcador no lo borra. Texto del toast de R5 alineado a «Foto actualizada» en el spec.
- **Prueba en dispositivo (T17):** HONOR ABR-NX1 (Android 16), APK debug con JDK 21. Los 3 destinos en local y servidor (API temporal de la rama con BD nueva vía `adb reverse`), R8, cancelar en ambos modos y caso sin muerte: todo OK. `am kill` bastó (9 veces); iAware mató la app solo 3 veces. `mtime` del JPEG 4–11 ms tras `openedAt`; 0 bytes al cancelar. No probados en dispositivo (cubiertos por unit tests): otro modo, destino borrado, sesión caducada. Efecto colateral: se sustituyó la foto del vehículo de prueba «Informe Golf».
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #82 dialog-long-names

- **Rama:** `feat/dialog-long-names` (`sdd: false`). Detectado al probar #79: el diálogo «¿Eliminar «JPEG_…»?» de las facturas se salía de la pantalla en el móvil.
- **Causa:** `contentClassName` era un `grid` sin columnas explícitas; la columna `auto` crecía hasta el min-content del nombre sin espacios. `break-words` no reduce el min-content.
- **Cambios:** `apps/web/src/components/ui/dialog.tsx`: contenido con `min-w-0 grid-cols-[minmax(0,1fr)]`; títulos y descripciones de `Dialog`/`AlertDialog` con `min-w-0 wrap-anywhere`; `DialogFooter` con `min-w-0 sm:flex-wrap`. Quitados dos `break-words` redundantes en `maintenance-attachments.tsx`. Todos los diálogos con nombres heredan el arreglo.
- **Tests:** `dialog.test.tsx` (4, nombre de 255 caracteres sin espacios). Web 706. `pnpm harness --full` en verde.
- **Comprobación visual:** DOM replicado con el CSS compilado (Playwright, 360/1280 px, claro/oscuro): «Eliminar» pasa de 45–2874 px a 45–315 px dentro de la tarjeta. Prueba del humano en el HONOR con la APK debug: OK.
- **Revisión:** APPROVED a la primera (`progress/review_dialog-long-names.md`); avisos: el test no cubre `Dialog` ni `sm:flex-wrap`; `attachment-viewer.tsx:57` conserva un `break-words` sobrante.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-19 — #80 mobile-local-export-ranged-reads

- **Rama:** `feat/mobile-local-export-ranged-reads` (`sdd: true`). Spec en `specs/mobile-local-export-ranged-reads/` (16 requirements, 12 tasks). Sigue a #75: el renderer del WebView llegaba a ~1,07 GB porque `native-storage.read` leía cada adjunto entero en base64.
- **Verificado:** `@capacitor/filesystem` 8.1.5 hace lecturas por rango reales en Android (`skipNBytes` + lectura hasta `length`). Trampas evitadas: `length: 0` lee todo y un `offset` fuera de rango falla, así que el tamaño sale de `stat`.
- **Cambios:** `openFile(path)` en `streamDataExportZip` (`packages/shared`, una entrada abierta a la vez; `push` en entrada cerrada también lanza). `readChunks(key, chunkBytes)` en `LocalFileStore`: dispositivo con `stat` + `readFile({ offset, length })` y error si el trozo no mide lo pedido; almacén en memoria con hook `onChunk`. Export local en trozos de `EXPORT_READ_BYTES` (256 KiB) con `flush()` por trozo; zip idéntico byte a byte al de #75.
- **Gate 1:** aprobado sin cambios.
- **Tests:** `data-export-zip.test.ts` (+3), `native-storage.test.ts` (+5), `local-export.test.ts` (+5, sustituye `keeps at most one file…`), `clientBuiltZip()` del import por trozos de 64 KiB. Web 715, api 373. `pnpm harness --full` en verde.
- **Revisión:** APPROVED a la primera (`progress/review_mobile-local-export-ranged-reads.md`); avisos: sin test del `push` en entrada cerrada; el iterador no se cierra si falla la escritura (sin consecuencias).
- **Prueba en dispositivo (T11):** HONOR, 450 MB en 24 PDF de 15–20 MB (~488 MB de zip). Pico del renderer 284 MB RSS / 205 MB PSS (frente a ~1,07 GB); app ≤ 379 MB RSS; 395 s (~30 % más lento que #75, por la concatenación de `readFull` en Kotlin); 40/40 entradas con sha256 correcto; import 201. Datos restaurados (copia en `~/ikrive-backups/2026-11-19-pre-80/`). Se mantiene 256 KiB; si la lentitud molesta, zip nativo o `fetch` de `convertFileSrc` como feature aparte.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-20 — #83 release-v0-3-0

- **Rama:** `feat/release-v0-3-0` (`sdd: false`). Release de lo integrado desde v0.2.0 (#71, #73, #75, #77, #79, #80, #81, #82) y cierre de la fase 8.
- **Versión:** el humano pidió 0.2.1; el leader detectó que hay funciones nuevas (cámara, AVIF, recuperación de fotos) y el humano eligió 0.3.0.
- **Cambios:** `CHANGELOG.md` `[0.3.0] - 2026-11-20` (Added/Changed/Fixed, enlaces de comparación), `0.3.0` en los 7 `package.json`, `docs/PLAN.md` (fase 8 ✅ y apartado «Después de v0.2.0»), README (estado v0.3.0, app móvil [x]), `docs/mobile.md` (#77 ya no es limitación; «no está» en vez de «todavía» para import y enlaces públicos en local) y ejemplos de `docs/self-hosting.md`.
- **Revisión:** APPROVED en la segunda ronda (`progress/review_release-v0-3-0.md`). Ronda 1: el CHANGELOG afirmaba que antes de #75 Android cerraba la app al exportar, sin constancia; se reescribió como riesgo de memoria. Se añadieron las pérdidas al recuperar la foto (#81).
- **Aviso:** un `pnpm harness --full` falló una vez y pasó en las cuatro siguientes sin cambios; test inestable sin identificar (no guardada la salida). Anotar cuál es si se repite.
- **Gate 2:** «merge» del humano → PR. El tag `v0.3.0` se sube después, con confirmación explícita.

## 2026-11-23 — #84 csv-import-parsers

- **Rama:** `feat/csv-import-parsers` (`sdd: true`). Spec en `specs/csv-import-parsers/` (41 requirements, 29 tasks). Primera feature de la fase 9.
- **Formatos:** investigados en código y ejemplos públicos (`progress/explore_csv-import-parsers_formatos.md`). No se han probado con exports reales: **pendiente antes de v0.4.0**.
- **Cambios:** módulo puro `@ikrive/shared/csv-import`, sin dependencias: lector CSV tolerante, detección de Fuelio, Drivvo y LubeLogger, CSV genérico con mapeo, `key` determinista para deduplicar en #85 y `droppedFuelFields` para el aviso de #86.
- **Gate 1:** aprobado tras dos cambios (separador solo en columnas importadas; fechas ISO antes que el formato declarado). Backlog: #86 avisa de notas y gasolinera; #87 importa los gastos.
- **Revisión:** APPROVED en la sexta ronda (`progress/review_csv-import-parsers.md`). Corregidos: cuelgue cuadrático con un CSV de 80 KB, claves de `Object.prototype` en fecha y secciones, total 0 en Drivvo y `key` distinta con coste 0.
- **Gate 2:** tres rondas de cambios del humano: miles en importes, plurales de categorías, combustible sin importe (R38, R39), total negativo (R40) y volumen 0 con importe (R41). Límite de tamaño llevado a #85 y #86.
- **Tests:** `packages/shared` 274, web 715, api 373. `pnpm harness --full` en verde.
- **Avisos:** con varios fallos en una fila solo se informa del primero; `Motes` cuenta como inspección. `apps/web/src/features/mobile/camera-restore-handler.test.tsx` es inestable: falló durante la implementación y en una pasada de `pnpm harness --full` al cerrar (no encuentra «Foto actualizada» a tiempo), y pasó en las seis siguientes sin cambios. Esta rama no toca `apps/`. Probable origen del fallo anotado en #83; conviene arreglarlo aparte.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-24 — #94 slow-and-flaky-tests

- **Rama:** `feat/slow-and-flaky-tests` (`sdd: false`, sin spec). Solo tests, helpers de test y `CONTRIBUTING.md`; ningún timeout subido.
- **Zip:** `data-export-zip.test.ts` superó el timeout de 5 s en la CI del PR #83. Causa: `toEqual` sobre `Uint8Array` de ~1 MB (~1,6 s por comparación). Helper `expectSameBytes` (`src/test/bytes.ts` en shared y en web, duplicado a propósito): 3413 → 27 ms. Mismo patrón en `local-export.test.ts` (3884 → 81 ms) y `native-export.test.ts` (2141 → 83 ms).
- **Cámara:** `camera-restore-handler.test.tsx` era el test inestable de #83 y #84. Causa: su primer `findByText` (1 s) cubría el arranque en frío de la app más la restauración, 450–930 ms bajo la carga de `pnpm -r test`. `renderApp` espera ahora al primer `onRendered` del router (afecta a 12 ficheros); ventana 121–213 ms.
- **Evidencia:** 20/20 de ambos ficheros aislados y 20/20 con las tres suites en paralelo (`progress/impl_slow-and-flaky-tests.md`).
- **Revisión:** APPROVED a la primera (`progress/review_slow-and-flaky-tests.md`). Avisos: `renderApp` espera hasta el timeout del test si la primera navegación no termina; exportar el helper de bytes desde shared si aparece un tercer uso.
- **Backlog:** añadido #95 `slow-data-dir-test` (test de la API que arranca el servidor con `spawnSync`, ~3,6 s).
- **Tests:** shared 279, web 720, api 373. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-24 — #85 csv-import-apply

- **Rama:** `feat/csv-import-apply` (`sdd: true`). Spec en `specs/csv-import-apply/` (28 requirements, 25 tasks). Exploración en `progress/explore_csv-import-apply_{api,local}.md`.
- **Cambios:** `planCsvImport`, `decodeCsv` y `csvImportSummary` en `@ikrive/shared/csv-import` (deduplicación por `csvRowKey` contra lo guardado y dentro del fichero, repostajes y mantenimientos antes que lecturas sueltas, conflicto de odómetro y fecha futura por fila). `POST /api/vehicles/:id/csv-import` (multipart, `options` antes de `file`, 201 / 200 con `dryRun`, 413 por encima de `CSV_IMPORT_MAX_BYTES` = 5 MiB antes de parsear, 404 de vehículo ajeno, una transacción). `csvImport.import` en el DataSource HTTP y local con las mismas reglas. Sin cambios de BD; lecturas sueltas como `manual`.
- **Gate 1:** aprobado tras un cambio: `encodingReplaced` en el resumen si el fichero no es UTF-8 válido (R28, fixture Latin-1).
- **Revisión:** APPROVED a la primera (`progress/review_csv-import-apply.md`). Avisos para #86/#87: R7 «del mismo fichero» solo probado en la función pura (ningún formato mezcla tipos; añadir e2e cuando #87 lo haga); `options` después de `file` se ignora en silencio; fallo de escritura local llega como error del motor, no `ApiError`; `rejected` va en orden de proceso, no de fila; mensaje de `unit_mismatch` omite unidades nulas del origen.
- **Tests:** shared 292, web 731, api 391. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-25 — #86 csv-import-web

- **Rama:** `feat/csv-import-web` (`sdd: true`). Spec en `specs/csv-import-web/` (23 requirements, 18 tasks).
- **Cambios:** ruta `/import` con tarjeta de acceso en Ajustes (servidor y local). El navegador analiza con el parser de #84 para mostrar el formato detectado, pedir solo las opciones que faltan o mapear un CSV genérico; los recuentos salen de la vista previa (`dryRun`) de #85 y la importación es la misma llamada sin `dryRun`. Avisos de notas/gasolinera, UTF-8 y `unit_mismatch` (solo informa). Ficheros por encima de `CSV_IMPORT_MAX_BYTES` no se leen. `CSV_KIND_COLUMNS` exportado en shared. Sin cambios de BD ni API.
- **Gate 1:** aprobado tras un cambio: Importar desactivado con 0 filas válidas (R15 ampliado, R23).
- **Prueba en teléfono:** opción A, se hace en el APK dentro de la release #93 (añadido a su acceptance).
- **Revisión:** APPROVED en la segunda ronda (`progress/review_csv-import-web.md`); faltaba el test de R1 en modo local. Avisos: `key` de fila `${type}:${row}` colisionaría si el parser diera dos errores por fila; «Kilometraje» también con millas, coherente con el resto de la app.
- **Tests:** shared 292, web 759, api 391. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-25 — #95 slow-data-dir-test

- **Rama:** `feat/slow-data-dir-test` (`sdd: false`). Adelantada a #87 a petición del humano.
- **Medición:** tsx solo ~40 ms; el coste (~1,1 s, 2,3–2,9 s con caché de tsx fría) era el grafo de imports estáticos de `app.ts`, jobs y dispatcher que `server.ts` cargaba antes de comprobar `DATA_DIR` (`progress/impl_slow-data-dir-test.md`).
- **Cambios:** `server.ts` solo importa de forma estática `./config` y `./lib/data-dir`; el resto con `import()` tras `ensureWritableDataDirOrExit`, mismo orden de arranque. El test usa `spawn` asíncrono (no bloquea el worker), mantiene las aserciones e2e y baja el timeout de 40 s a 10 s. De ~2,6–3,6 s a ~150 ms aislado (~415 ms en la suite). Bundle de producción verificado (health, SIGTERM, DATA_DIR sin permisos).
- **Revisión:** APPROVED (`progress/review_slow-data-dir-test.md`). En Gate 2 el humano pidió aplicar el aviso 1 (señal y stderr en el mensaje si el hijo no sale con 1); APPROVED en la segunda vuelta. Avisos vigentes: el test se salta como root (ya pasaba); el bundle se reparte en chunks en `dist/`, así que el Dockerfile debe seguir copiando `dist/` entero.
- **Tests:** api 391, web 759. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-25 — #87 vehicle-expenses-api

- **Rama:** `feat/vehicle-expenses-api` (`sdd: true`). Spec en `specs/vehicle-expenses-api/` (37 requirements, 32 tasks). Exploración en `progress/explore_vehicle-expenses-api_{api,local,csv}.md`.
- **Cambios:** tabla `expenses` (migración `0013_expenses`; `date`, `category` de `EXPENSE_CATEGORIES`, `title?`, `description?`, `cost` > 0; sin km ni adjuntos; cascada con el vehículo). CRUD `/api/vehicles/:id/expenses` (404 de ajenos, fecha futura 400) y grupo `expenses` en el DataSource HTTP y local. `computeVehicleStats`: `spending.expenses`, `expensesByCategory`, `costPerDistance.expenses/total` (sin compra) y `expenses` por mes. Zip v1 con `expenses` `.default([])` (huella #44 intacta), export API/local e import API. CSV: `expense` como `CsvRowKind` (Fuelio `## Costs`, Drivvo `##Expense`, LubeLogger `tax`, genérico), `matchExpenseCategory`, clave `expense|fecha|título|importe`, sin lectura de odómetro; `not_maintenance` eliminado. Web mínima: `totalCreated`, `SUMMARY_KEYS`, i18n.
- **Gate 1:** aprobado sin cambios; un solo spec. Se añadió al acceptance de `release-v0-4-0` el aviso de que un zip nuevo en un servidor anterior pierde los gastos.
- **Revisión:** APPROVED a la primera (`progress/review_vehicle-expenses-api.md`). Avisos: etiqueta «Gastos» en plural; sin test propio de huella con zip v1 sin `expenses`; test local `rejects invalid, future and unknown expenses without writing` resetea `statements` dos veces; caché de Vitest con migraciones nuevas (→ #96); ayuda del coste total sin gastos hasta #88.
- **Backlog:** añadido #96 `vitest-cache-new-migrations` (`sdd: false`), antes de #89.
- **Tests:** shared 313, web 765, api 401, e2e 6. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-26 — #96 vitest-cache-new-migrations

- **Rama:** `feat/vitest-cache-new-migrations` (`sdd: false`). Adelantada a #88 y #89 a petición del humano.
- **Causa:** el `fsModuleCache` de Vitest 5 (activo por defecto, `node_modules/.vitest-cache`) solo excluye los módulos con el literal `import.meta.glob(`; `apps/web/src/lib/data-source/local/migrations.ts` usa `import.meta.glob<string>(` y se cacheaba con la lista de `.sql` antigua (`progress/impl_vitest-cache-new-migrations.md`).
- **Cambios:** plugin en `apps/web/vitest.config.ts` con `configureVitest` + `defineCacheKeyGenerator(skipImportMetaGlob)` (`src/test/fs-module-cache.ts`, 3 tests, uno sobre el `migrations.ts` real). `database.test.ts` usa `BUNDLED_MIGRATIONS.length` en vez de 14 fijo. Repro con migración temporal en verde y contraprueba sin plugin en rojo; sin coste de tiempo apreciable (~11 s).
- **Revisión:** APPROVED a la primera (`progress/review_vitest-cache-new-migrations.md`). Avisos: el regex también casa en comentarios/strings (inocuo); el plugin sobra si Vitest corrige la comprobación literal (reportable upstream); la caché local se regenera una vez.
- **Tests:** web 768, api 401. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-26 — #88 vehicle-expenses-web

- **Rama:** `feat/vehicle-expenses-web` (`sdd: true`). Spec en `specs/vehicle-expenses-web/` (23 requirements, 16 tasks).
- **Cambios:** sección «Otros gastos» en la ficha (`features/expenses/`): listado por fecha desc, filtro por categorías presentes, alta solo en vehículos activos, edición y borrado con confirmación, servidor y local. Estadísticas: gastos en la ayuda de «Coste total», métrica «Otros gastos por km» (rejilla 3×2), serie apilada «Otros gastos» en «Gasto por mes» y «Gasto por categoría» conjunta (`categorySpendingRows`) con dos series. Solo web.
- **Gate 1:** aprobado con un cambio: `other` = «Varios» / «Miscellaneous».
- **Desviaciones aceptadas:** serie de gastos con `--color-warning` (ámbar) porque `--color-deep` no contrastaba (1,15:1 en oscuro); eje Y de categorías con `interval={0}` y altura creciente con más de 8 filas.
- **Revisión:** APPROVED a la primera (`progress/review_vehicle-expenses-web.md`). Avisos: badge de ancho variable desalinea títulos en escritorio (igual en mantenimientos/repostajes; pulido conjunto aparte); token `--chart-*` propio si `--color-warning` se usa para avisos en stats; importe 0 con mensaje genérico; «Tax» singular en en; radio superior en meses sin gastos.
- **Tests:** shared 313, web 803, api 401, e2e 7. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-27 — #97 list-badge-column-alignment

- **Rama:** `feat/list-badge-column-alignment` (`sdd: false`). Aviso del reviewer de #88; adelantada a #89 a petición del humano.
- **Causa:** cada fila era su propia rejilla `grid-cols-[auto_1fr_auto]`, así que la columna del badge (`min-w-20`) se calculaba por fila y las etiquetas largas desplazaban el título.
- **Cambios:** `components/ui/badge-list.ts` (`badgeListClassName` + `badgeListRowClassName`: lista en rejilla de 3 columnas desde `sm` y filas con `subgrid`) en otros gastos, repostajes, mantenimientos (alineación por listado completo, años incluidos) y odómetro. Móvil idéntico píxel a píxel. E2E `e2e/tests/list-alignment.spec.ts` (falla sin el cambio). Documentado en `CONTRIBUTING.md` › Diseño.
- **Revisión:** APPROVED a la primera (`progress/review_list-badge-column-alignment.md`). Avisos: `subgrid` requiere Chrome/WebView 117 (hueco 111–116; degrada a la disposición móvil o la anterior sin perder contenido); E2E solo en es; odómetro sigue sin alinear en móvil a propósito.
- **Tests:** `pnpm harness --full` en verde; `pnpm test:e2e` 8/8.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-27 — #89 vehicle-documents-api

- **Rama:** `feat/vehicle-documents-api` (`sdd: true`). Spec en `specs/vehicle-documents-api/` (33 requirements, 28 tasks), con 3 exploraciones previas (`progress/explore_vehicle-documents-api_*.md`).
- **Cambios:**
  - **Datos y API:** tabla `vehicle_documents` (migración `0014`) y CRUD `/api/vehicles/:id/documents` con `status` vigente/próximo/caducado calculado en la zona horaria del usuario y listado por vencimiento.
  - **Adjuntos:** el módulo de adjuntos pasa a padre genérico (`maintenance` | `document`, rutas registradas dos veces) y admite varios ficheros por documento; se borran con el documento y con el vehículo.
  - **Avisos:** van en el mismo `runReminders`, con la clave `document:<id>:<status>:<expiryDate>`, que vuelve a avisar al renovar.
  - **Modo local:** el mismo CRUD, los adjuntos y `generateLocalReminders`, con las mismas funciones puras.
  - **Zip:** `documents` en el v1 con `.default([])`.
- **Gate 1:** aprobado sin cambios al spec y sin partir la feature. El criterio de downgrade de #93 se amplía para incluir documentos.
- **Gate 2:** el humano pide dos cambios a partir de los avisos del reviewer: reutilizar `vehicleName` y un test de la hora de aviso. Segunda vuelta APPROVED.
- **Revisión:** APPROVED (`progress/review_vehicle-documents-api.md`). Avisos pendientes:
  - el esquema de export no aplica los límites de creación; se abre #98 `data-import-strict-schemas`, que entra en v0.4.0 antes de #93;
  - `evaluated` del job cuenta también los documentos.
- **Tests:** shared 324, web 811, api 426, e2e 6. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano → PR.

## 2026-11-30 — #90 vehicle-documents-web

- **Rama:** `feat/vehicle-documents-web` (`sdd: true`). Spec en `specs/vehicle-documents-web/` (41 requirements, 27 tasks).
- **Cambios:**
  - **Ficha:** sección «Documentos» con alta, edición, renovación y borrado, estado de vigencia del DTO y archivos (también con la cámara y su recuperación), en servidor y en local.
  - **Renovar:** `PATCH` solo de `expiryDate`, posterior a la actual; los archivos anteriores se conservan.
  - **Calendario:** `documentCalendarEvent` en `packages/shared`, evento de todo el día en el vencimiento.
  - **Compartido:** adjuntos en `features/attachments/` y menú de calendario genérico, sin cambios de comportamiento en facturas, reglas ni feed.
- **Gate 1:** aprobado con un cambio: R37 y T24 incluyen editar en modo local.
- **Revisión:** vuelta 1 CHANGES_REQUESTED (los tests de R30 no comprobaban la clave de caché; sin errores de producción); vuelta 2 APPROVED (`progress/review_vehicle-documents-web.md`).
- **Corrección:** en Gate 1 se dijo que la vigencia se refresca al volver a la ventana; es falso (`refetchOnWindowFocus: false`). Se corrige `design.md`, sin tocar código.
- **Avisos pendientes:** sin probar en Android (criterio añadido a #93); «1.5» leído como 15 por `parseInteger` (se abre #99 `integer-input-decimals`, antes de #93); «Archivos» se puede cerrar durante una subida; una foto recuperada abre el alta aunque el vehículo se haya vendido o archivado; `daysFromToday` duplicado en dos E2E; capturas del README sin la sección.
- **Tests:** shared 328, web 879, api 426; e2e 10/10 en la vuelta 1. `pnpm harness --full` en verde.
- **Gate 2:** «merge» del humano, con las tres propuestas del leader → PR.

## 2026-11-30 — #91 oidc-login-api

- **Rama:** `feat/oidc-login-api` (`sdd: true`). Spec en `specs/oidc-login-api/` (37 requirements activos, 38 tasks), con 2 exploraciones previas (`progress/explore_oidc-login-api_*.md`).
- **Cambios:**
  - **Configuración y discovery:** grupo opcional `OIDC_*`; el discovery no bloquea el arranque y se reintenta. `GET /api/public/auth-config` anuncia el proveedor solo si está disponible.
  - **Login web:** proveedor propio sobre Better Auth (en vez de `genericOAuth`) en `apps/api/src/oidc/`, con PKCE, `state`, `nonce` e `id_token` verificado con `jose`. No guarda tokens del proveedor. Errores como redirección con código estable.
  - **Cuentas:** respeta `DISABLE_SIGNUP` y las desactivadas; vincula por email solo si está verificado en ambos lados.
  - **Protección:** 20/min por `request.ip` en los endpoints OIDC; su query no llega al log ni a la consola de Better Auth.
  - **Dependencias:** `jose` directa y `better-auth` 1.7.7 exacta en api y web. Sin migración.
- **Cambia también sin OIDC:** host o protocolo inválido en `/api/auth/*` da 400 en vez de 500; menos detalle de los errores en las rutas del callback y de OIDC; `err.rawPacket` no se registra.
- **Gate 1:** primera vuelta con cambios (partir en #91 y #100 `oidc-link-app-api`, límite con la IP de Fastify, versión exacta también en web, criterios de #92); segunda, aprobado.
- **Revisión:** dos CHANGES_REQUESTED (límite evitable por la `allowList` global; `code`/`state` en el log; valores de la query en la consola de Better Auth) y APPROVED en la tercera (`progress/review_oidc-login-api.md`). El leader eligió el arreglo A para la consola.
- **Tests:** api 663, web 879, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** IdP real, navegador, HTTPS, arm64 y `pnpm test:e2e`; Docker, solo por el implementer y antes de las correcciones. Prueba manual con un IdP real añadida a #93.
- **Gate 2:** «merge con los avisos» del humano. Se corrigen design › Logs y R35; la concurrencia se acepta en #91 y #100 gana el índice único de `account` (su spec, aún sin aprobar, hay que revisarlo); #92 avisa de emails reciclados; se abre #101 `api-request-hardening` (límite global evitable y query sin escapar en consola, anteriores a #91), antes de #93 → PR.

## 2026-11-30 — #101 api-request-hardening

- **Rama:** `feat/api-request-hardening` (`sdd: true`). Spec en `specs/api-request-hardening/` (12 requirements, 19 tasks). Se adelanta a #100, que sigue en `spec_ready`.
- **Cambios:**
  - **Límite:** la exención mira la ruta que encontró Fastify (`isApiRoute`), no la URL. Cubre el global y los de 10/min de los informes, que `/%61pi/…` y la forma absoluta también esquivaban. CORS y el fallback de la SPA siguen con `isApiRequest`.
  - **Consola de auth fuera de OIDC:** cada registro, escapado y en una línea, también con valores del cuerpo; `onError` fijo, así que los errores inesperados salen una vez y por el logger.
  - **OIDC:** mismos logs y 20/min; sus grafías raras cuentan además en el global. Se adapta un test de #91, de una ruta no OIDC.
- **Gate 1:** aprobado con dos cambios: T9 (emoji compuestos) y T19 (`pnpm test:e2e`).
- **Revisión:** vuelta 1 CHANGES_REQUESTED (un test nuevo generaba 10 PDF y fallaba por timeout en 3 de 7 ejecuciones); vuelta 2 APPROVED (`progress/review_api-request-hardening.md`). El leader autorizó corregir el comentario de `OIDC_RATE_LIMIT`, fuera del spec aprobado.
- **Tests:** api 680, web 879, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` sobre el código final: reviewer 10 de 10, implementer 9 de 10, leader 2 de 2. `pnpm test:e2e` 10 de 10.
- **Sin probar:** navegador con proxy real, HTTPS y Docker.
- **Avisos pendientes:** dos `console` directos del adaptador de Better Auth sin escapar, a repasar al actualizarlo.
- **Gate 2:** «merge» del humano con las dos propuestas: R1 exceptúa las rutas con límite propio, y se abren #102 `tests-near-timeout` (timeouts con carga, también en `main`) y #103 `rate-limit-head-get` (contadores separados de HEAD y GET), antes de #93 → PR.

## 2026-12-01 — #102 tests-near-timeout

- **Rama:** `feat/tests-near-timeout` (`sdd: false`). Solo tests, helpers, configuración de tests y `CONTRIBUTING.md`; sin código de producción.
- **Causas:** hoja de estilos de Sonner en jsdom, arranque en frío de la app en el primer test de cada fichero, scrypt al registrar usuarios, `tiny-inflate` en el PDF y trabajo repetido en dos tests.
- **Cambios:**
  - **Web:** `setup.ts` quita la hoja de Sonner; `render-app.tsx` carga los chunks y arranca la app al importarse; estadísticas dibuja los gráficos en `beforeAll`.
  - **API:** `test/setup.ts` baja el coste de scrypt y usa zlib en vez de `tiny-inflate`, con su test; el límite del informe repite un PDF y el de estáticos va en paralelo.
- **Mediciones (reviewer, `main` → rama):** 10/10 → 10/10 con carga normal; 4/5 → 5/5 con 14 procesos; 0/3 → 3/3 con 56. «saves the reminder hour», máximo 4.201 → 1.167 ms; «rate limits the report», 3.794 → 433 ms. Total de API y web ~26 → ~20 s.
- **Matiz:** en «saves the reminder hour» casi toda la bajada viene de mover el arranque en frío fuera del tiempo medido (solo con la reducción quedaba en 3,0–3,6 s). Aceptado por el humano en el Gate 2. Con 14 procesos llegó a 1.578 ms.
- **Revisión:** APPROVED a la primera (`progress/review_tests-near-timeout.md`).
- **Tests:** api 682, web 880, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI, antes del PR.
- **Avisos pendientes:** las esperas del arranque usan 1 s y, si expiran, cae el fichero entero; el comentario de `apps/api/test/setup.ts` sobre `inflateInto` solo vale con el tamaño exacto, que las fuentes siempre cumplen.
- **Incidencia:** el implementer abrió con un glob demasiado amplio transcripciones de otros agentes o sesiones en `/tmp`; según su informe, no las usó.
- **Gate 2:** «merge con propuestas» del humano: dos frases de `CONTRIBUTING.md` y tres features nuevas, #104 `wrong-password-test` (antes de #93), #105 `web-tests-order-independent` y #106 `report-font-inflate` (después de v0.4.0) → PR.

## 2026-12-01 — #104 wrong-password-test

- **Rama:** `feat/wrong-password-test` (`sdd: false`). Solo tests, sin código de producción.
- **Cambios:** `apps/api/test/wrong-password.test.ts` (13 tests): login, `/change-password` y `/verify-password` con cuatro contraseñas incorrectas cada uno, y login correcto después de uno fallido.
- **Mutación (reproducida por el reviewer en una copia):** con `verify: async () => true` fallan los 13 y pasan los otros 682.
- **Revisión:** APPROVED a la primera (`progress/review_wrong-password-test.md`).
- **Tests:** api 695, web 880, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI, antes del PR. No se han ejecutado los E2E de Playwright.
- **Hallazgo:** `/verify-password` admite, con sesión, unos 300 intentos de contraseña por minuto (límite global de Fastify), frente a 18 de `/change-password`. El informe del implementer no menciona el límite de Fastify.
- **Incidencia:** el reviewer lanzó `pkill -f client.mjs` sin listar antes los procesos; no se puede descartar que cerrara otro proceso del humano. El `pkill -f "src/server.ts"` siguiente no llegó a ejecutarse.
- **Gate 2:** «merge» del humano, con dos añadidos: feature #107 `verify-password-disabled` (antes de #93) y regla de parar procesos solo por PID en `AGENTS.md` y los agentes → PR.

## 2026-12-01 — #107 verify-password-disabled

- **Rama:** `feat/verify-password-disabled` (spec en `specs/verify-password-disabled/`, 7 R / 9 T).
- **Cambios:** `apps/api/src/auth.ts` define siempre `disabledPaths` con `/verify-password`; las rutas sociales siguen cerradas solo con OIDC. Tests: `disabled-paths.test.ts` (6, nuevo), los 4 de `/verify-password` de `wrong-password.test.ts` pasan a ser 6, y `listenRaw` acepta `body`.
- **Mediciones (reviewer, servidor real con `NODE_ENV=production`):** intentos evaluados con el patrón de #104, 300 en `main` → 0 en la rama, con y sin OIDC. 10.262 peticiones con otras grafías, métodos y cabeceras y 30 valores de `BASE_URL`: 0 verificaciones.
- **Revisión:** APPROVED a la primera y otra vez tras los cambios de Gate 2 (`progress/review_verify-password-disabled.md`). Las mutaciones de T8 caen; solo sobrevive una inocua del reviewer.
- **Tests:** api 703, web 880, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** el test de rutas cerradas no recorre los endpoints del plugin OIDC propio (los ejercita `oidc-flow.test.ts`); si una petición del test de grafías se cuelga, cada test tarda 15 s; ningún test detectaría otra ruta que verifique contraseñas en una versión futura de Better Auth.
- **Gate 1:** «aprobado con propuestas» (`test/helpers.ts` en el design y mutación de la URL exacta en T8).
- **Gate 2:** «merge con propuestas» (filas en el test de grafías, cierre de la app si falla y texto de `design.md`) → PR.

## 2026-12-01 — #108 oidc-account-unique

- **Rama:** `feat/oidc-account-unique` (spec en `specs/oidc-account-unique/`, 14 R / 14 T). Separada de #100 en el Gate 1 de #100, que sigue en `spec_ready` sin aprobar.
- **Cambios:** migraciones `0015_dedupe_accounts` (SQL a mano, excepción aprobada) y `0016_account_unique`; índice único en `account(provider_id, account_id)`; cola `createTurn` (`apps/api/src/oidc/turn.ts`) para las escrituras de los callbacks OIDC, con borrado del usuario sin cuenta. Tests: cuatro ficheros nuevos en la API (51) y uno en `database.test.ts` (web).
- **Bloqueo:** el `implementer` paró tras T1 porque a la tabla de esperas del design le faltaban las operaciones HMAC de la cookie `dont_remember`. «Adelante con propuestas» del humano: tabla, «Qué lo acota» y T12 corregidos.
- **Mediciones (reviewer):** 5000 bases aleatorias con 8268 filas duplicadas y 3000 ejecuciones aleatorias de la cola, sin desviaciones; 37 mutaciones, tres supervivientes. **(implementer):** 60 pasadas de T12 con el código final, sin falsos avisos.
- **Revisión:** APPROVED a la primera (`progress/review_oidc-account-unique.md`).
- **Tests:** api 754, web 881, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR; la migración en un dispositivo Android (#93).
- **Avisos pendientes:** la lista de recursos de T12 depende de la versión de Node; la migración borra filas duplicadas y no se puede deshacer; las notas de #100 están en `progress/notes_oidc-link-app-api.md`.
- **Incidencias:** el `implementer` sobrescribió por error ficheros de un prototipo anterior en el scratchpad (regla nueva: directorio con `mktemp -d`); el `timeout` de su script paró 28 procesos suyos sin comprobar antes el PID; las pruebas de carga afectaron al equipo del humano (20 de las pasadas, con 28 procesos, las añadió el leader sin avisar).
- **Gate 1:** «aprobado con propuestas».
- **Gate 2:** «merge con propuestas» (notas para #100) y regla nueva: avisar antes de usar mucha CPU → PR.

## 2026-12-02 — #100 oidc-link-app-api

- **Rama:** `feat/oidc-link-app-api` (spec en `specs/oidc-link-app-api/`, 24 R y 26 T en vigor; lo retirado pasó a #108).
- **Cambios:** `apps/api/src/oidc/plugin.ts` (vinculación explícita `link` y canje `exchange` con PKCE para la app), `errors.ts`, `auth.ts` y el esquema de `packages/shared`. `link` y `app` pasan por la cola de #108 sin cambiarla. Tests: `oidc-link` y `oidc-app` (nuevos), casos `link`/`app` y `hmacLeft` en `oidc-turn-waits`, T33 (cola solo en el callback), y ajustes de `oidc-flow`, `rate-limit`, `oidc-provider` y `oidc-concurrency`. `docs/self-hosting.md`.
- **Mediciones:** 19 mutaciones del implementer, todas cazadas; el reviewer repitió las de T33, R15, R20 y la del cuerpo de `link`. Sin pasadas con carga (decisión 13), todas las suites con 4 hilos.
- **Revisión:** APPROVED a la primera y tras Gate 2 (`progress/review_oidc-link-app-api.md`).
- **Tests:** api 852, web 881, shared 328, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR. La UI de vincular y de la app es de #92.
- **Avisos pendientes:** `code_challenge_method` se ignora (un `plain` se trata como S256); el choque con el índice en `link` registra `Unexpected error`, sin valores (decisión 11).
- **Gate 1:** «aprobado».
- **Gate 2:** «merge con propuestas»: test de los destinos del cuerpo de `link`, contrato del design con el 415 y el `callbackURL`, y recuentos del informe → PR.

## 2026-12-02 — #92 oidc-login-web

- **Rama:** `feat/oidc-login-web` (spec en `specs/oidc-login-web/`, 32 R y 19 T). Exploración previa en `progress/explore_oidc-login-web_{api,client}.md`.
- **Cambios:** solo cliente y docs, la API no cambia. Botón «Entrar con <proveedor>» y mensajes de `?oidc_error` en `/login` (quita el parámetro con `replace`, R32); página pública `/app-login` con un toque y aviso; en la APK, verifier PKCE en `localStorage` (`ikrive.oidcPending`, 10 min, ligado al servidor y borrado antes del canje), Custom Tab con `@capacitor/browser` 8.0.5, intent filter `com.ikrive.app://oidc` y canje con `appUrlOpen`/`getLaunchUrl`; tarjeta de vinculación en Ajustes (solo web); textos es/en de los 11 códigos; sección OIDC con ejemplo de Authentik en `docs/self-hosting.md`.
- **Revisión:** APPROVED a la primera y tras Gate 2 (`progress/review_oidc-login-web.md`).
- **Tests:** api 853, web 986, shared 328, db 3, mobile 32, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR; el flujo en un dispositivo y con un IdP real, incluido el enlace de vuelta con el WebView del móvil (#93). Revisión visual con la API simulada; las capturas quedaron en el scratchpad, fuera del repo.
- **Avisos pendientes:** una URL de lanzamiento reentregada con otro login pendiente gasta ese verifier y acaba en `flow_expired`; si se pierde la cookie `oidc_flow`, el error sale en la Custom Tab y no en `/app-login` (servidor, #100).
- **Gate 1:** «aprobado con cambios» (R32: quitar `?oidc_error` en `/login`).
- **Gate 2:** cambios pedidos (`parseAppLink` sin `new URL()` y test del verifier borrado al salir el canje), segunda revisión APPROVED, «merge» → PR.

## 2026-12-02 — #99 integer-input-decimals

- **Rama:** `feat/integer-input-decimals` (`sdd: false`, sin spec; guiada por los `acceptance`).
- **Cambios:** `parseInteger` (`apps/web/src/features/vehicles/numbers.ts`) acepta solo dígitos o grupos de miles (primer grupo de 1–3 dígitos, el resto de 3, mismo separador en todo el número); «1.5», «1,5», «12.34» y mezclas dan `NaN` → error del campo sin llamar a la API. Comentario de `parseWholeNumber` en documentos corregido; su comportamiento no cambia. Tests de parser, reglas, odómetro, repostajes y mantenimientos.
- **Revisión:** APPROVED a la primera (`progress/review_integer-input-decimals.md`).
- **Tests:** api 853, web 1012, db 3. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** ahora se rechazan (con error de campo) «12  345», espacios mezclados con NBSP, «0.500»/«01.234» y grupos que no son de 3; el formulario de vehículo no tiene test propio de decimales; «1.234» vale 1234 también en inglés.
- **Gate 2:** «merge» → PR.

## 2026-12-02 — #98 data-import-strict-schemas

- **Rama:** `feat/data-import-strict-schemas` (spec en `specs/data-import-strict-schemas/`, 18 R y 14 T; T14 = cambios de Gate 2).
- **Cambios:** cada entidad de `packages/shared/src/schemas/data-export.ts` deriva de su esquema de creación (`.required()`/`.extend()`/`.omit({ token: true })`), sin límites propios; se exportan `vehicleFieldsSchema`, `scheduleFieldsSchema` (+ `hasScheduleInterval`, `SCHEDULE_INTERVAL_REQUIRED`) y `fuelLogFieldsSchema`, y hay `attachmentFileNameSchema` nuevo. Un valor fuera de límites responde 400 con la ruta antes de escribir en BD o disco; los canales con config inválida dan 400 en vez de omitirse (cambia R18 de `data-import-api`). `buildDataExport` ya no valida con `parse` (el export no puede dar 500) y copia campo a campo; las claves de config de canal salen de `channelExportConfigSchemas`. El import normaliza como al crear (matrícula/VIN en mayúsculas).
- **Revisión:** APPROVED a la primera y tras los cambios de Gate 2 (`progress/review_data-import-strict-schemas.md`).
- **Tests:** shared 350, api 856, web 1012, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** un repostaje con precio calculado > 1e9 exporta pero no reimporta hasta corregirlo (#109 `fuel-computed-price-cap`); el `as DataExportNotificationChannel` de `channelOf` sigue, compensado por un test; la ida y vuelta de T11 usa un nombre de adjunto ASCII (los emojis se prueban contra el esquema).
- **Gate 1:** «aprobado»; se añade #109 al backlog.
- **Gate 2:** cambios pedidos (derivar las claves de config de canal de los esquemas y test de ajustes con claves extra), segunda revisión APPROVED, «merge» → PR.

## 2026-12-03 — #103 rate-limit-head-get

- **Rama:** `feat/rate-limit-head-get` (spec en `specs/rate-limit-head-get/`, 9 R y 12 T).
- **Cambios:** `/api/public/reports/:token` y `/api/vehicles/:id/report.pdf` declaran `exposeHeadRoute: false` y un `app.head` (`headNotAllowed` en `lib/http.ts`) que responde 405 `Allow: GET` sin generar el PDF y cuenta en el límite global; `MethodNotAllowedError` en `lib/errors.ts`. El GET mantiene un único cupo de 10/min. HEAD sin sesión al informe de venta → 401. Límite global y de OIDC sin cambios. `route-limits.test.ts` falla si una ruta con límite propio conserva el HEAD automático. CHANGELOG › Unreleased › Fixed.
- **Mediciones:** 3 mutaciones en una copia del scratchpad, todas detectadas; quitar solo `exposeHeadRoute: false` con el `app.head` presente hace que Fastify no arranque (HEAD duplicado).
- **Revisión:** APPROVED a la primera (`progress/review_rate-limit-head-get.md`).
- **Tests:** api 862, web 1012, shared 350, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** un cliente que solo haga HEAD para validar el enlace verá 405; otras rutas GET caras sin límite propio (export, calendario) siguen ejecutando el handler en HEAD, bajo el contador global compartido.
- **Gate 1:** «aprobado» con cambios (test de rutas sin HEAD automático; mutaciones solo en el scratchpad).
- **Gate 2:** «merge» → PR.

## 2026-12-03 — #109 fuel-computed-price-cap

- **Rama:** `feat/fuel-computed-price-cap` (spec en `specs/fuel-computed-price-cap/`, 10 R y 14 T).
- **Cambios:** `MONEY_MAX` en `schemas/common.ts`; `computedFuelPriceIssue` en `schemas/fuel-logs.ts` culpa al precio enviado (o a `quantity` si no se envió ninguno) cuando el precio calculado supera 1e9. `createFuelLogSchema` lo añade como issue en su `transform`, así que API, modo local e import CSV (Drivvo incluido) lo rechazan al crear; el `update` de la API y del modo local lo comprueba antes de `validate` y de escribir (400 `Validation failed`, antes que el 409 del odómetro). `resolveFuelPrices` / `editedFuelPrices` sin cambios. CHANGELOG › Unreleased › Fixed.
- **Revisión:** APPROVED a la primera (`progress/review_fuel-computed-price-cap.md`).
- **Tests:** api 866, web 1013, shared 356, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** el test del modo local solo cubre los paths `pricePerUnit` (crear) y `quantity` (editar); al editar, el problem del modo local no lleva `detail` (la API sí). El precio calculado que se redondea a 0 sigue sin ida y vuelta (#110 `fuel-computed-price-zero`).
- **Gate 1:** «aprobado»; se añade #110 al backlog.
- **Gate 2:** «merge» → PR.

## 2026-12-03 — #110 fuel-computed-price-zero

- **Rama:** `feat/fuel-computed-price-zero` (spec en `specs/fuel-computed-price-zero/`, 10 R y 11 T).
- **Cambios:** `computedFuelPriceIssue` (`packages/shared/src/schemas/fuel-logs.ts`) también devuelve issue cuando un precio calculado no enviado es `<= 0` tras el redondeo (mensaje `The computed <field> would round to 0`), con el mismo `blame` y contrato que #109. Sin cambios en los puntos de llamada (create del esquema, `update` de API y modo local), `domain/fuel.ts` ni `drivvo.ts`. CHANGELOG › Unreleased › Fixed.
- **Revisión:** APPROVED a la primera (`progress/review_fuel-computed-price-zero.md`).
- **Tests:** api 870, web 1014, shared 362, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** el test del modo local no cubre el caso con `pricePerUnit` enviado (mismo helper, cubierto en shared y API).
- **Gate 1:** «aprobado». Tras Gate 1, el implementer se bloqueó en T5: dos tests de #109 partían de `quantity 10000 / totalPrice 1` (pricePerUnit 0); el humano aceptó cambiar ese dato a `totalPrice: 10` sin tocar aserciones (T5 y T9 actualizadas).
- **Gate 2:** «merge» → PR.

## 2026-12-07 — #93 release-v0-4-0

- **Rama:** `feat/release-v0-4-0` (`sdd: false`, guiada por los `acceptance`). Replanificación previa: #105 y #106 pasan a la fase 10 con #111 y #112 (hallazgos de las pruebas manuales) y #113 y #114 (de la revisión).
- **Cambios:** `CHANGELOG.md` `[0.4.0] - 2026-12-07` con «Antes de actualizar» (zip de v0.4.0 en versiones anteriores; la migración OIDC borra identidades repetidas, copia antes), Added, Changed y Fixed (incluidas #109 y #110); `0.4.0` en los 7 `package.json`; `docs/PLAN.md` fase 9 ✅ y fase 10 nueva; README en/es, `docs/mobile.md`, `docs/self-hosting.md` (con el aviso de que cerrar sesión no cierra la del proveedor); placeholder `0.4.0` en `bug_report.yml`.
- **Pruebas manuales:** en el APK por adb (2026-12-04, `main` `118353c` sobre una debug con datos locales): #108 migraciones OK, #86 import CSV OK (3000 filas en ~65 s, #112), #90 documentos OK (cámara, recuperación tras matar el proceso, calendario). OIDC (#91, #92, #100) OK el 2026-12-07 por el humano con Keycloak 26 e Ikrive por HTTPS con `tailscale serve`, en navegador y APK.
- **Revisión:** APPROVED a la primera (`progress/review_release-v0-4-0.md`).
- **Tests:** api 870, web 1014, shared 362, db 3, e2e unitarios 6. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** las notas de la GitHub Release salen de `--generate-notes`; tras el tag hay que poner a mano la sección `[0.4.0]` con `gh release edit` (#113 lo automatiza).
- **Gate 2:** «merge» → PR.

## 2026-12-09 — #105 web-tests-order-independent

- **Rama:** `feat/web-tests-order-independent` (`sdd: false`, guiada por los `acceptance`). Antes, en `main`: plan de las fases 10 y 11 (#115–#128) en `feature_list.json` y `docs/PLAN.md` (`329ed22`).
- **Causas (las tres en código común):** el flag `loaded` de los mocks de `lib/native-*` sobrevivía entre tests porque Vitest cachea el módulo mockeado todo el fichero (6 ficheros); el store de módulo de Sonner repetía los toasts activos en cada `Toaster` nuevo; `use-user-locale.test.tsx` volvía i18n a `es` antes del `cleanup()`, con la app aún montada.
- **Cambios:** helper `apps/web/src/test/module-imports.ts` (`trackImports`, reinicia el flag y vuelve a registrar el mock con `vi.doMock` antes de cada test) con su test; `src/test/setup.ts` hace `toast.dismiss()` y vuelve a `es` tras `cleanup()` y antes de `localStorage.clear()`; 8 ficheros de test adaptados; `CONTRIBUTING.md` › Tests documenta el orden independiente y `trackImports`.
- **Verificación:** 10 semillas del implementer (1, 2, 3, 42, 123, 777, 2026, 9999, 31337, 65535) y 2 del reviewer (4242, 8675309), todas 1020/1020. Suites con `--maxWorkers=14` y de una en una (aprobado por el humano: ~5 min de CPU).
- **Revisión:** APPROVED a la primera (`progress/review_web-tests-order-independent.md`), con pruebas de mutación del helper y del setup.
- **Tests:** web 1020 (antes 1014). `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR.
- **Avisos pendientes:** un rodeo para toasts antiguos en `settings-page.test.tsx` y los `toast.dismiss()` de 28 ficheros sobran ahora; inocuo, limpiable en otra feature.
- **Gate 2:** «merge» → PR.

## 2026-12-10 — #106 report-font-inflate

- **Rama:** `feat/report-font-inflate` (spec `specs/report-font-inflate/`, 17 requirements, 16 tasks).
- **Causa:** fontkit descomprimía la tabla `glyf` entera del `.woff` con `tiny-inflate` en cada lectura de glifo.
- **Cambios:** `woffToSfnt` y `reportFontDataUrl` en `packages/shared/src/sale-report-pdf/woff.ts` (fflate, sin `node:*`); react-pdf recibe la fuente sfnt como data URL. `ReportFontSource` asíncrono y registro de fuentes que se reintenta si alguna falla. API: `createReportFontSource` con caché por proceso. Modo local: `fetch` del asset y conversión. Fuera el sustituto de `tiny-inflate` de `apps/api/test/setup.ts`. Script `scripts/bench/sale-report.mjs`. CONTRIBUTING y CHANGELOG.
- **Medición (misma máquina, Node v24.19.0):** mediana de la API 91 → 23 ms (frío 209 → 112); chunk `sale-report-pdf` +1 853 B (+775 gzip); `.woff` sin cambios; imagen 236,3 MB antes y después. En informes de cientos de mantenimientos la mejora es menor (domina la maquetación de react-pdf).
- **Revisión:** APPROVED a la primera (`progress/review_report-font-inflate.md`).
- **Tests:** api 872, web 1023. `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR; el informe en un teléfono real.
- **Avisos pendientes:** `unzlibSync` no comprueba el Adler-32 (cubierto por el test tabla a tabla); `checkSumAdjustment` de `head` no se recalcula (fontkit no lo valida).
- **Gate 1:** «aprobado». **Gate 2:** «merge» → PR.

## 2026-12-10 — #111 vehicle-history-paginated

- **Rama:** `feat/vehicle-history-paginated` (spec `specs/vehicle-history-paginated/`, 17 requirements, 15 tasks; R16 foco y R17 scroll añadidos en Gate 1 a propuesta del leader).
- **Cambios:** la ficha del vehículo pinta repostajes, mantenimientos y gastos de 20 en 20 solo en la vista (API, `DataSource`, `packages/` y BD sin cambios). `lib/pagination.ts` (`paginate`, `HISTORY_PAGE_SIZE`), `lib/use-page.ts` (vuelta a la 1 al cambiar el filtro, acota al borrar), `components/pager.tsx` (`nav` con nombre, rango `aria-live`, foco al botón contrario con `preventScroll`, scroll al principio del historial tras pulsar). Mantenimientos agrupa por año solo la página. Textos es/en y CHANGELOG.
- **Prueba en móvil real (HONOR, Android 16, APK debug, modo local, 3000 repostajes; BD del usuario respaldada y restaurada con sha256 idéntico):** 20 filas, orden y foco correctos. Apertura en frío ~1,8–2,2 s (1 repostaje: ~0,7 s; antes ~4 s); en caliente 0,7–0,85 s. Encontró un salto de ~2000 px al pulsar «Última»/«Primera» (`focus()` sin `preventScroll`): vuelta al implementer (caso E), arreglado y verificado de nuevo en el móvil.
- **Revisión:** APPROVED dos veces (`progress/review_vehicle-history-paginated.md`).
- **Tests:** web 1053 (antes 1023). `pnpm harness --full` en verde.
- **Sin probar:** la CI y los E2E de Playwright, antes del PR; TalkBack.
- **Avisos pendientes:** el gráfico «Consumo por tramo» pinta un `<circle>` por tramo (~3000) y es lo que más pesa ahora → nueva feature #129 `stats-charts-long-history` (alta en esta rama). Tras «Última», el encabezado quedó una vez a 280 px en lugar de ~100 (algo por encima cambia de altura tras el scroll); no bloquea.
- **Gate 1:** «aprobado con tus dos cambios». **Gate 2:** «merge» → PR.

## 2026-12-10 — #112 local-csv-import-speed

- **Rama:** `feat/local-csv-import-speed`. Spec en `specs/local-csv-import-speed/`: 12 requirements y 12 tasks. En Gate 1 entraron dos ajustes del leader: la prueba en el móvil pasa a recomendada en Gate 2, con su cifra en el CHANGELOG, y las dos mediciones de CPU quedan autorizadas de antemano.
- **Medición primero:** `pnpm --filter @ikrive/web perf:csv-import` queda fuera de `pnpm test`.
  - Motor puenteado: cada llamada resuelve en una macrotarea y queda contada.
  - CSV Fuelio de 3000 filas, determinista.
  - Tiempo modelado = mediana en Node + llamadas × `L`, con `L = 9,94 ms` calibrado con los 65 s de #93.
  - Hubo tres ejecuciones en lugar de dos: la primera no imprimió la línea por el reporter `minimal` de Vitest cuando lo lanza un agente. Arreglado con `reporters: ['default']`. El humano autorizó la ejecución extra.
- **Cambios:**
  - `local/csv-import.ts`: las escrituras van en lotes. Hay un `INSERT` de varias filas por tabla, con como mucho 999 parámetros por sentencia, ids generados en JS, sin `RETURNING` y todo en la misma transacción.
  - `planCsvImport` (`packages/shared`): detecta los conflictos de odómetro con dos árboles de Fenwick (máximo por prefijo y mínimo por sufijo). Solo cuando hay conflicto llama a `validateOdometerWrite`, así que el conflicto que devuelve es el mismo de antes.
  - Tests: snapshot de equivalencia versionado, generado antes del cambio; vista previa y rollback; y un test que compara el plan nuevo con el anterior sobre datos generados.
- **Resultado (Node):**
  - Llamadas al motor: 5828 → 62.
  - Tiempo modelado: 65 029 → 772 ms (1,2 %).
  - `maxBlockMs`: 64 → 10 ms.
  - Huella idéntica.
- **Prueba en móvil real:**
  - Montaje: HONOR, Android 16, APK debug, modo local y un vehículo nuevo vacío. La hizo el leader por CDP a petición del humano.
  - Datos del usuario: respaldados en `~/ikrive-backups/2026-12-10-pre-112/` y restaurados con sha256 idéntico.
  - Tiempos: import de 3000 repostajes en **~3,0 s** (antes ~65 s en #93, con otro CSV) y vista previa en ~1,1 s.
- **Revisión:** APPROVED a la primera (`progress/review_local-csv-import-speed.md`).
- **Tests:** shared 368, api 872 y web 1060. `pnpm harness --full` en verde.
- **Avisos pendientes:**
  - Las filas de un lote comparten `createdAt`, así que `listFuelLogs` puede devolver en cualquier orden dos repostajes importados con la misma fecha y el mismo odómetro. El impacto es mínimo.
  - El «antes» en el móvil no se repitió con el mismo CSV.
- **Gate 1:** «aprobado con tus cambios» y autorización de las 2 mediciones (más 1 extra). **Gate 2:** «merge» → PR.

## 2026-12-10 — #113 release-notes-from-changelog

- **Rama:** `feat/release-notes-from-changelog`. Spec en `specs/release-notes-from-changelog/`: 13 requirements y 8 tasks. Gate 1 sin cambios.
- **Cambios:**
  - `apps/mobile/scripts/release-notes.mjs`: `releaseNotes(changelog, tag, { repository })` y CLI. Extrae la sección `[X.Y.Z]` del CHANGELOG (con «Antes de actualizar»), corta antes de la siguiente `##` o de las definiciones de enlaces, y falla con `::error::` si no hay sección, si está vacía o si el tag no es `vX.Y.Z`. Con `GITHUB_REPOSITORY`, los enlaces relativos apuntan al blob del tag.
  - `release.yml`: job `notes` del que dependen `image` y `android`; la release se crea con `--notes-file` o, si ya existe, se actualiza con `gh release edit`. Sin `--generate-notes`.
  - `docs/mobile.md` › «Publicar una versión»: de dónde salen las notas y el comando local.
- **Revisión:** APPROVED a la primera (`progress/review_release-notes-from-changelog.md`).
- **Tests:** api 872 y web 1060, más los de `apps/mobile`. `pnpm harness --full` en verde.
- **Avisos pendientes:**
  - Un tag de pre-release (`v1.0.0-rc.1`) casa con el trigger, pero ahora hace fallar `notes` y no publica ni la imagen.
  - La reescritura de enlaces no trata enlaces con título ni bloques de código; el CHANGELOG actual no tiene ninguno.
  - La primera ejecución real será el tag v0.5.0: ejecutar antes el comando en local.
- **Gate 1:** «aprobado». **Gate 2:** «merge» → PR.

## 2026-12-11 — #114 csv-import-card-expenses

- **Rama:** `feat/csv-import-card-expenses`. Spec en `specs/csv-import-card-expenses/`: 4 requirements y 6 tasks. Gate 1 sin cambios.
- **Cambios:**
  - `csvImport.settingsCard.description` (tarjeta de Ajustes) y `csvImport.description` (cabecera de `/import`) enumeran repostajes, mantenimientos, otros gastos y lecturas de kilometraje, en es y en.
  - `settings-page.test.tsx` comprueba los dos textos exactos en español; `locales.test.ts` comprueba que en es y en contienen `expenses.title` en minúsculas.
  - Sin entrada en `CHANGELOG.md` (retoque de texto).
- **Revisión:** APPROVED a la primera (`progress/review_csv-import-card-expenses.md`).
- **Tests:** shared 368, db 3, api 872 y web 1061. `pnpm harness --full` en verde.
- **Avisos pendientes:** el test de locales no comprueba el texto exacto en inglés, solo que contiene «other expenses».
- **Gate 1:** «aprobado». **Gate 2:** «merge» → PR.

## 2026-12-14 — #115 server-backups

- **Rama:** `feat/server-backups`. Exploración en `progress/explore_server-backups_{jobs,storage}.md`. Spec en `specs/server-backups/`: 24 requirements y 27 tasks.
- **Gate 1:** «aprobado con tu cambio». El leader añadió un candado en el proceso (409 en la copia manual si ya hay otra en marcha; la programada se salta) y la limpieza de temporales huérfanos al empezar (R22–R24).
- **Cambios:**
  - `apps/api/src/lib/backup.ts`: `createBackup` hace una instantánea con la API de backup online de SQLite (asíncrona) y escribe con yazl `DATA_DIR/backups/ikrive-backup-<UTC>.zip` (`ikrive.db` + `uploads/**`) vía `.partial` + `rename`. La retención solo se aplica tras un éxito; si falla, limpia los temporales de ese intento.
  - `apps/api/src/jobs/backup.job.ts`: `runBackup` avisa a cada admin activo con `backup_failed` (dedupe por admin y día UTC; in-app y canales) y relanza el error. `startBackupJob` solo se programa con `BACKUP_CRON`.
  - Config `BACKUP_CRON` (validada con croner) y `BACKUP_RETENTION` (≥ 1, 7 por defecto).
  - `backup` en `JOB_NAMES`, el endpoint de admin y el CLI. `jobRunSummarySchema` pasa a ser una unión discriminada por `job`.
  - `docs/self-hosting.md`: copias automáticas, restauración en una carpeta `data` vacía y lanzamiento manual (409/500).
- **Revisión:** APPROVED a la primera (`progress/review_server-backups.md`).
- **`pnpm harness --full`:** verde. Una pasada de Gate 2 falló en la web con la CPU al 100 % por otros procesos; la web aislada y la siguiente pasada completa salieron en verde.
- **Avisos pendientes:**
  - Si falla la retención tras un zip correcto, el zip se queda y el job avisa como fallido (aceptado frente a la letra de R10).
  - Con SIGTERM no se espera a la copia en curso.
  - Un adjunto borrado en plena copia la hace fallar (posible mejora: saltar los `ENOENT`).
  - El reloj hacia atrás puede pisar una copia.
  - El aviso lleva el error en crudo, con rutas.
  - `job backup` por CLI durante una copia del servidor no está protegido; está documentado.
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #116 api-tokens-api

- **Rama:** `feat/api-tokens-api`. Exploración en `progress/explore_api-tokens-api_{auth,routes}.md`. Spec en `specs/api-tokens-api/`: 20 requirements y 12 tasks.
- **Gate 1:** «aprobado» sin cambios. Implementación propia en vez de `@better-auth/api-key` (better-auth 1.7.7 no lo trae y su sesión simulada no distingue token de sesión ni mira `disabled_at`).
- **Cambios:**
  - Tabla `api_tokens` (migración `0017_api_tokens.sql`): selector único + SHA-256 del verificador, `expires_at` y `last_used_at` opcionales, cascada con `user`.
  - Esquemas `createApiTokenSchema`, `apiTokenSchema` y `apiTokenSecretSchema` en `@ikrive/shared`.
  - Módulo `apps/api/src/modules/api-tokens/`: `POST`/`GET /api/me/api-tokens` y `DELETE /api/me/api-tokens/:id`, con `preValidation: requireSession`.
  - `plugins/auth.ts`: `Authorization: Bearer ikv_…` se verifica antes de `getSession` (401 igual para mal formado, revocado, caducado o usuario desactivado); nuevo `requireSession`; `requireAdmin` y el puente `/api/auth/*` responden 403 a tokens. El bearer de sesión nativo sigue igual.
  - Entrada en `CHANGELOG.md`.
- **Revisión:** APPROVED a la primera (`progress/review_api-tokens-api.md`).
- **Tests:** shared 372, db 3, api 912, web 1062, mobile 45. `pnpm harness --full` en verde.
- **Avisos pendientes:**
  - `POST /api/admin/jobs/:name/run` usa `preHandler` (preexistente): un token con parámetros inválidos recibe 400 antes del 403. Se arregla pasándolo a `preValidation`.
  - Un token puede leer y modificar los canales de notificación y usar export/import (decisión 6 aprobada); #117/#118 deben explicarlo.
  - `last_used_at` hace un UPDATE por petición con token.
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #117 api-tokens-web

- **Rama:** `feat/api-tokens-web`. Spec en `specs/api-tokens-web/`: 20 requirements y 12 tasks. Solo web, sin cambios de API ni BD.
- **Gate 1:** «aprobado» sin cambios.
- **Cambios:**
  - `DataSource.apiTokens` (`list`, `create`, `revoke`): `http.ts` contra `/api/me/api-tokens`; el modo local rechaza con 501.
  - `features/api-tokens/`: `ApiTokensSection` (formulario nombre + caducidad Sin/30/90/180/365, valor mostrado una sola vez con `CopyUrlField`, lista con creado/último uso/caducidad y badge «Caducado», revocar con `AlertDialog`), `queries.ts` con `useQuery` dentro de la tarjeta para que un fallo no rompa Ajustes.
  - Tarjeta en `/settings` tras «Calendario», oculta en modo local. 26 textos `apiTokens.*` en es/en. Entrada en `CHANGELOG.md`.
  - Mock `GET /me/api-tokens` en los tests que pintan `/settings` y en `test/render-app.tsx`.
- **Revisión:** APPROVED a la primera (`progress/review_api-tokens-web.md`).
- **Gate 2:** cambio pedido: `gcTime: 0` en `useCreateApiToken` para que el valor del token no quede en la mutation cache, con test. Re-revisión APPROVED.
- **Tests:** web 1078, api 912, shared 372, db 3, e2e 6. `pnpm harness --full` en verde.
- **Avisos pendientes:** contraste del botón `accent` en claro → backlog #130 `accent-button-contrast` (`sdd: false`).
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #118 api-openapi-docs

- **Rama:** `feat/api-openapi-docs`. Spec en `specs/api-openapi-docs/`: 20 requirements y 13 tasks. Exploración en `progress/explore_api-openapi-docs_{routes,serving}.md`.
- **Gate 1:** «aprobado» sin cambios; se añade #131 `api-docs-link` al backlog (enlace desde la tarjeta de tokens).
- **Cambios:**
  - `@fastify/swagger` (OpenAPI 3.1, esquema `apiToken` http/bearer) con `openApiTransform` en `lib/openapi.ts`:
    - excluye `/api/auth/*`, admin, gestión de tokens, `public/auth-config`, la propia documentación y lo que no sea `/api/`;
    - documenta las respuestas binarias y multipart vía `config.openapi`, las 204 con `NO_CONTENT` y marca las rutas públicas con `security: []`.
  - Módulo `openapi`: `GET /api/openapi.json` y `/api/docs` (Swagger UI con `init.js` propio, sin scripts en línea ni CDN; CSP sin cambios), públicos. Recursos copiados a `dist/docs/` por tsup.
  - `docs/api.md` con tokens, `curl` y Home Assistant (`rest_command` + automatización de odómetro); enlaces en los README y entrada en `CHANGELOG.md`.
  - `@scarf/scarf: false` en `allowBuilds` y `supports-color` en `OPTIONAL_UNBUNDLED` (desviaciones aceptadas).
- **Revisión:** APPROVED a la primera (`progress/review_api-openapi-docs.md`).
- **Tests:** api 930, web 1078, shared 372, db 3, mobile 45. `pnpm harness --full` en verde. Imagen amd64 238,8 MB; smoke en verde.
- **Avisos pendientes:** las exclusiones comparan por prefijo sin barra final (una futura `/api/docs-foo` quedaría oculta sin que el test lo note).
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #119 schedule-estimated-date-alert

- **Rama:** `feat/schedule-estimated-date-alert`. Spec en `specs/schedule-estimated-date-alert/`: 14 requirements y 13 tasks. Exploración en `progress/explore_schedule-estimated-date-alert_{status,notifications}.md`.
- **Gate 1:** «aprobado» sin cambios.
- **Cambios:**
  - `computeScheduleDue` (`packages/shared`): un umbral por estimación (hoy ≥ fecha estimada − `warnDays`) lleva a `due_soon`, nunca a `overdue`.
  - Nuevo `dueSoonByEstimate` en `ScheduleDue` y `maintenanceScheduleSchema`: `true` solo si la estimación es la única causa.
  - Mismo tipo `schedule_due_soon` y misma `reminderDedupeKey`: el aviso posterior por km no se repite. API y modo local sin cambios de código.
  - Línea `schedules.dueSoonByEstimate` en la fila del plan (es/en).
  - Notas de sustitución en `specs/maintenance-schedules-api` (R22, decisión 3), `specs/in-app-notifications/design.md` y `docs/PLAN.md`; entrada `Changed` en `CHANGELOG.md`.
- **Revisión:** APPROVED a la primera (`progress/review_schedule-estimated-date-alert.md`).
- **Tests:** web 1082, api 931, shared 375, db 3, e2e 6. `pnpm harness --full` en verde.
- **Avisos pendientes:**
  - El test local de R10 no comprueba que la segunda pasada siga generando el borrador `due_soon`.
  - Al desplegar, planes «Al día» pueden pasar a «Próximo» y avisar una vez.
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #120 recurring-expenses-api

- **Rama:** `feat/recurring-expenses-api`. Spec en `specs/recurring-expenses-api/`: 28 requirements y 24 tasks. Exploración en `progress/explore_recurring-expenses-api_{domain,jobs,portability}.md`.
- **Gate 1:** aprobado con dos cambios del leader:
  - Activar la recurrencia no rellena el pasado (R24/R25, `resolveRecurrenceWatermark`).
  - Idempotencia entre procesos (R26).
- **Cambios:**
  - Migración `0018_recurring_expenses`: `recurrence_months`, `recurrence_end_date` y `recurrence_last_date` (la marca). La serie es el gasto original y las copias son gastos normales, sin enlace.
  - `packages/shared/src/domain/recurring-expenses.ts`:
    - Ocurrencias con ancla + n·intervalo y `nextRecurrenceDate`.
    - `pendingRecurrences` con un tope de 24 por serie y ejecución.
    - Notificación `expense_recurring_created`.
  - Job horario `recurring-expenses`:
    - Se programa con `REMINDERS_ENABLED`, a la hora de aviso del usuario, y también se lanza desde admin y el CLI.
    - Lectura, y después una transacción `immediate` con actualización condicional de la marca. Copias y notificaciones van en la misma transacción, antes del dispatch.
  - Modo local: generación desde `notifications.list()` dentro de la transacción de `generateLocalReminders`.
  - Export/import: los campos van tras `.required()` con `default(null)`; `formatVersion` sigue en 1 y los zips v1 se importan.
- **Revisión:** APPROVED a la primera (`progress/review_recurring-expenses-api.md`).
- **Gate 2:** cambios pedidos (avisos 1 y 2):
  - R27: un PATCH nunca baja la marca (`raiseWatermarkTo`).
  - R28: la transacción del job vuelve a comprobar que el vehículo y el usuario siguen activos.
  - Re-revisión APPROVED.
- **Tests:** api 955, web 1090, shared 386, db 3, e2e 6. `pnpm harness --full` en verde.
- **Avisos pendientes:**
  - `storedImportRows` no compara columnas futuras de `expenses`.
  - En local se abre una transacción por cada `list()` tras la hora de aviso.
  - El job cambia el `updatedAt` de la serie (a tener en cuenta en #121).
- **Gate 2:** «merge» → PR.

## 2026-12-15 — #121 recurring-expenses-web

- **Rama:** `feat/recurring-expenses-web`. Spec en `specs/recurring-expenses-web/`: 28 requirements y 16 tasks. Exploración en `progress/explore_recurring-expenses-web_{expenses,renewal}.md`.
- **Gate 1:** aprobado sin cambios.
- **Cambios:**
  - `expenseCategoryForDocument` en `packages/shared` (insurance→insurance, registration→tax, inspection→other, other→other).
  - Formulario de gastos: casilla «Gasto recurrente» con intervalo (12 por defecto, 1..120) y fin opcional; error de fin en su campo (cliente y 400 de la API). `toUpdateBody` solo envía claves de recurrencia si el gasto guardado o el formulario son serie; desmarcar envía `null`.
  - Lista: solo la serie se marca («Cada n meses · Siguiente: fecha» / «Sin más repeticiones»); las copias se ven como gastos normales.
  - Renovación: coste opcional; con coste, PATCH del documento y después `expenses.create` con fecha de hoy, categoría propuesta, título del documento y recurrencia opcional. Sin coste, igual que antes. Si falla el gasto se conserva la renovación y sale un aviso. Los campos sobreviven a la restauración de cámara (`expense?` opcional).
  - Sin cambios en API, DataSource ni OpenAPI.
- **Revisión:** APPROVED a la primera (`progress/review_recurring-expenses-web.md`).
- **Tests:** web 1125, api 955, shared 387, db 3. `pnpm harness --full` en verde.
- **Avisos aceptados:**
  - Los errores de recurrencia y del gasto de la renovación (`superRefine`) aparecen en un segundo intento si falla un campo base.
  - Dos toasts si falla el gasto al renovar.
- **Gate 2:** «merge» → PR.

## 2026-12-16 — #129 stats-charts-long-history

- **Rama:** `feat/stats-charts-long-history`. Gate 1 aprobado sin cambios. #122 (release v0.5.0) se deja para después del resto de la fase 10.
- **Cambios:** `apps/web/src/features/stats/series-density.ts` (`seriesDensity(length, plotWidth)`, `longSeriesTickCount`). En `stats-charts.tsx`, una serie de más de 60 puntos se pinta sin puntos en «Consumo por tramo» y sin animación de entrada, y su eje X lleva ⌊ancho del área de trazado / 70 px⌋ etiquetas, entre 2 y 6 (`interval` numérico, sin medir cada etiqueta en el DOM). El ancho se mide con `onResize` del `ResponsiveContainer` (`usePlotWidth`). `Y_AXIS_WIDTH` y `margin` explícito (`TIME_SERIES_MARGIN`, T16) salen de constantes. Las barras siguen siendo una por mes; «Gasto por categoría», datos y tooltips no cambian.
- **Cambios de diseño durante la implementación:** 6 etiquetas fijas → 4 fijas → según el ancho. Las dos primeras opciones se solapaban en el móvil, porque el área de trazado mide ~200 px y no 266. Con 70 px salen 2 etiquetas en el móvil y 4 en escritorio. En Gate 2 el humano pidió el `margin` explícito (T16). La medida real del ancho de las etiquetas, en vez de los 70 px fijos, queda para #132.
- **Pruebas manuales (T11):** build propio con 3000 repostajes, sin solape a 390 px ni a 1280 px; capturas fuera del repo (`progress/impl_stats-charts-long-history.md`).
- **Revisión:** APPROVED, y de nuevo APPROVED tras T16 (`progress/review_stats-charts-long-history.md`).
- **Backlog:** añadida #132 `consumption-axis-year` (`sdd: false`): año en el eje de «Consumo por tramo» y número de etiquetas según el ancho medido del texto.
- **Tests:** web 1137, api 955, shared 387, db 3, e2e 6. `pnpm harness --full` en verde.
- **Avisos aceptados:** el primer fotograma en el móvil pinta 5 etiquetas antes de medir; la última etiqueta no siempre es la del último punto.
- **Gate 2:** «merge» → PR.
- **Reapertura (CI del PR #129):** `keeps the key figures and the category chart with a long history` superó el timeout de 5 s en la CI (5101 ms); los `ERROR [Better Auth]` del log eran stderr esperado de los tests de OIDC. Solo cambian los tests: cada uno monta la sección una vez, fixture `mediumHistory` (120 tramos y 120 meses) donde basta una serie larga, y R9 compara con valores fijos. El más lento baja de 1571 a 657 ms en local; con el código revertido fallan 4 tests. La primera vuelta del implementer lanzó varias ejecuciones de vitest a la vez y agotó la RAM del humano; se relanzó con una sola ejecución y `--maxWorkers=4`. Revisión APPROVED. web 1140. Gate 2: «merge» → push al PR.

## 2026-12-16 — #130 accent-button-contrast

- **Rama:** `feat/accent-button-contrast`. `sdd: false`, sin spec ni Gate 1.
- **Hallazgo:** el texto del botón accent ya cumplía AA (claro 9.00 / hover 7.58; oscuro 8.43 / hover 6.60). Lo que se veía flojo en móvil era el relleno menta contra la tarjeta blanca (1.31:1). El humano eligió la opción 1: borde sutil, sin cambiar colores del tema.
- **Cambios:** variante `accent` de `button.tsx` con `inset-ring inset-ring-accent-strong` (box-shadow interior de 1 px, no cambia el tamaño). Borde frente a `card`: 1.56 en claro, 1.83 en oscuro. Afecta a los 11 usos del botón accent.
- **Tests:** `apps/web/src/theme-contrast.test.ts` (lee `index.css`, contraste WCAG del texto y del borde frente a `card`/`background`) y `components/ui/button.test.tsx`. web 1155, api 955, shared 387, db 3, e2e 6, mobile 45; checks ejecutados de uno en uno con `--maxWorkers=4` por la restricción de CPU.
- **Revisión:** APPROVED (`progress/review_accent-button-contrast.md`).
- **Avisos aceptados:** el borde no llega a 3:1 (WCAG 1.4.11, no obligatorio aquí); en hover el borde se funde con el relleno; solo hay capturas de Ajustes; Biome ignora `components/ui`.
- **Gate 2:** «merge» → PR.

## 2026-12-17 — #132 consumption-axis-year

- **Rama:** `feat/consumption-axis-year`. `sdd: false`, sin spec ni Gate 1.
- **Cambios:** el eje X de «Consumo por tramo» lleva el año (`shortDateWithYear`) si las `endDate` de los tramos caen en más de un año natural (`spansSeveralYears`); el tooltip no cambia. En `series-density.ts`, el hueco fijo de 70 px se sustituye por el ancho de la etiqueta más ancha + 12 px (`longSeriesTickCount(plotWidth, labelWidth)`, entre 1 y 6). `useXAxisLabelWidth` mide con `OffscreenCanvas` (sin canvas, 0,6 × tamaño de letra por carácter) y calibra con una etiqueta ya pintada, porque con la letra mínima de Chrome el estilo computado no coincide con lo que se pinta.
- **Pruebas manuales:** build propio con 3000 repostajes, sin solapes a 320, 390 y 1280 px ni con la letra aumentada; capturas fuera del repo (`progress/impl_consumption-axis-year.md`).
- **Revisión:** APPROVED a la primera (`progress/review_consumption-axis-year.md`).
- **Tests:** web 1168, api 955, shared 387, db 3, e2e 6, mobile 45; checks ejecutados de uno en uno con `--maxWorkers=4` por la restricción de CPU. Antes del merge se repitieron lint, typecheck y los tests de web.
- **Avisos aceptados:** con letra muy grande o a 320 px puede quedar una sola etiqueta; si la fuente web carga tarde no se vuelve a medir hasta el siguiente render; dos tests dependen del fallback sin canvas y del número de canvas creados.
- **Gate 2:** «merge» → PR.

## 2026-12-17 — #131 api-docs-link

- **Rama:** `feat/api-docs-link`. Gate 1 aprobado con una corrección: enlace con `underline` fijo en vez de `hover:underline`.
- **Cambios:** `ApiDocsLink` en la tarjeta «Tokens de API» (`api-tokens-section.tsx`), con `apiUrl('/api/docs')`. En la web abre una pestaña nueva; en la app, `openInBrowser` (`@capacitor/browser`, cargado con `import()`) y un toast si falla. El nombre accesible dice dónde se abre. En modo local no aparece. Sin cambios en la API ni dependencias nuevas.
- **Prueba manual en Android 16:** APK debug instalada encima, con los datos conservados. Con un servidor de prueba, el enlace abre `/api/docs` en una Custom Tab (Firefox), la página carga y Atrás vuelve a Ajustes. El aviso de error se comprobó simulando el fallo del plugin. En modo local no hay tarjeta ni enlace.
- **Revisión:** APPROVED a la primera (`progress/review_api-docs-link.md`). Después, el leader movió la frase del enlace en `docs/api.md` al punto de `/api/docs`, por un aviso del reviewer.
- **Backlog:** añadida #133 `api-docs-subpath`: `/api/docs` usa rutas absolutas y no carga si el servidor se publica en una subruta.
- **Tests:** web 1172, api 955, shared 387, db 3, e2e 6, mobile 45. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Avisos aceptados:** una app nueva contra un servidor v0.4.0 o anterior abre un 404; «Try it out» no se probó en el móvil.
- **Gate 2:** «merge» → PR.

## 2026-12-17 — #122 release-v0-5-0

- **Rama:** `feat/release-v0-5-0` (`sdd: false`, guiada por los `acceptance`). Cierra la fase 10.
- **Cambios:** `CHANGELOG.md` `[0.5.0] - 2026-12-17` con «Antes de actualizar» (servidor antes que la app; un zip de v0.5.0 pierde la recurrencia en v0.4.0; avisos nuevos por la fecha estimada); `0.5.0` en los 7 `package.json`; `docs/PLAN.md` fase 10 ✅; README en/es, `docs/mobile.md`, `docs/self-hosting.md` y placeholder de `bug_report.yml`.
- **Prueba manual en el APK** (HONOR, Android 16, APK debug, modo local, por adb y CDP): un plan por km pasa a «Próximo» por la fecha estimada y el de control sigue «Al día»; un gasto mensual crea el del día y no rellena el pasado; un aviso de cada tipo, sin duplicados al reabrir ni al entrar en el margen en km. La lectura que entra en el margen se puso en la base. Datos respaldados en `~/ikrive-backups/2026-12-17-pre-122/` y restaurados con sha256 idéntico.
- **Revisión:** APPROVED a la primera (`progress/review_release-v0-5-0.md`).
- **Tests:** api 955, web 1172, shared 387, db 3, e2e unitarios 6, mobile 45. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez (`pnpm_config_workspace_concurrency=1`; pnpm 11 ignora `npm_config_…`).
- **Sin probar:** la CI, los E2E de Playwright y la imagen de Docker, antes del PR.
- **Avisos aceptados:** la app v0.5.0 falla en la ficha de un vehículo con otros gastos contra un servidor v0.4.0 (documentado; el humano no lo considera un problema porque aún no hay más usuarios); una app v0.4.0 mostraría la clave de los tipos de aviso nuevos; las capturas del README son del 6 de noviembre.
- **Gate 2:** «merge» → PR. El tag `v0.5.0` necesita confirmación aparte.

## 2026-12-17 — #135 account-password-change

- **Rama:** `feat/account-password-change`. Gate 1 aprobado sin cambios al spec.
- **Cambios:** tarjeta «Contraseña» en Ajustes (`features/account/`) con la actual, la nueva y su repetición. Usa `/change-password` de Better Auth con `revokeOtherSessions: true`: cierra todas las sesiones y abre una nueva, por cookie en la web y por token en la app. Solo aparece si la cuenta tiene contraseña (`account.hasPassword()`, con `list-accounts`) y nunca en modo local. Límites de 8 a 128 caracteres en `packages/shared`, usados por la API, el registro y la tarjeta. Sin cambios de base de datos ni rutas nuevas.
- **Decisiones del humano (Gate 1):** los tokens de API, el calendario iCal y los enlaces públicos sobreviven al cambio; el rate limit de Better Auth no se toca; una cuenta solo OIDC no puede crearse una contraseña.
- **Revisión:** APPROVED a la segunda (`progress/review_account-password-change.md`). La primera pidió un test de la tarjeta oculta mientras carga (R13); el código de producción no cambió.
- **Prueba en dispositivo** (HONOR, Android 16, APK debug con JDK 21 instalada encima, servidor temporal con BD nueva por USB): oculta en modo local, actual incorrecta, cambio con token nuevo y las demás sesiones en 401, y 429. Copia en `~/ikrive-backups/2026-12-17-pre-135/`; base de datos, archivos del usuario y estado del WebView restaurados y comprobados por sha256.
- **Tests:** web 1207, api 961, shared 387, db 3, e2e unitarios 6, mobile 45, y el E2E nuevo `change-password.spec.ts`. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Sin probar:** el error de red en el teléfono (cubierto por tests) y la suite E2E completa, antes del PR.
- **Avisos aceptados:** Android tarda ~1 s en escribir el token en disco, y si la app muere antes pide entrar de nuevo (el del login tarda lo mismo); ningún test comprueba los 10 s de la ventana del rate limit.
- **Gate 2:** «merge» → PR.

## 2026-12-18 — #124 smtp-email-channel

- **Rama:** `feat/smtp-email-channel`. Gate 1 aprobado con un cambio: R20 limita las pruebas de canal a 10 por minuto **por usuario** (`hook: 'preHandler'` + `keyGenerator`), no por IP, porque con `trustProxy: true` la IP sale de `X-Forwarded-For`.
- **Cambios:** `apps/api/src/lib/mailer.ts` (nodemailer 10, MIT-0, sin dependencias; una conexión por correo y timeout de 10 s con `AbortSignal`), reutilizable por #125. Variables `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` (`starttls` obligatorio por defecto, `tls`, `none`), `SMTP_USER`/`SMTP_PASSWORD` y `SMTP_FROM`; una configuración incompleta o no válida impide arrancar. Canal `email` que envía siempre al correo de la cuenta, en texto plano; `lastError` solo con códigos. `emailEnabled` en `GET /api/config`; sin SMTP, crear un canal de correo da 409 y los guardados fallan con `SMTP is not configured on this server`. Export/import sin dirección. Sin migración.
- **Revisión:** APPROVED a la primera (`progress/review_smtp-email-channel.md`). El leader corrigió en `docs/self-hosting.md` los avisos de documentación (espacios de `SMTP_PASSWORD`, servidores sin `AUTH`, formato de host y remitente, errores `ECONNECTION`/`EPROTOCOL`/`EAUTH`).
- **Tests:** api 987, web 1212, shared 389, db 3, e2e unitarios 6, mobile 45. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez. Servidor SMTP falso propio sobre `node:net` (`apps/api/test/smtp-server.ts`).
- **Sin probar:** un proveedor de correo real (pendiente antes de v0.6.0), los E2E, la imagen Docker (CI del PR) y TLS implícito de extremo a extremo (comprobado a mano con certificado autofirmado).
- **Avisos aceptados:** un `554 1.2.3.4 …` se guarda como `SMTP 554 1.2.3`; la ruta de prueba sin sesión responde 401 sin límite (no envía nada); los emails de cuenta no se verifican (mitigado por el límite y `DISABLE_SIGNUP`).
- **Gate 2:** «merge» → PR.

## 2026-12-22 — #125 password-reset-email

- **Rama:** `feat/password-reset-email`. Gate 1 aprobado sin cambios al spec.
- **Cambios:** «He olvidado mi contraseña» con los endpoints de Better Auth, solo con SMTP (sin él, 404). `apps/api/src/password-reset/` decide a quién se envía y lanza el correo sin esperarlo. Enlace propio `<BASE_URL>/reset-password#token=…`, de un solo uso y 1 hora; en la base solo queda el hash. Páginas `/forgot-password` y `/reset-password`, y `passwordReset` en `/api/public/auth-config`. Al restablecer se cierran todas las sesiones; desactivar una cuenta anula sus enlaces. Sin migración ni dependencias nuevas.
- **Decisiones del humano (Gate 1):** las cuentas solo OIDC no reciben correo; 3 enlaces vigentes por cuenta, además del límite por IP; los tokens de API, el calendario y los enlaces públicos sobreviven; toda petición tarda al menos 300 ms; tras restablecer hay que iniciar sesión.
- **Revisión:** APPROVED a la primera (`progress/review_password-reset-email.md`). El leader corrigió después los avisos de documentación (correos sin verificar en `docs/self-hosting.md` y el comentario de SMTP en `.env.example`).
- **Tests:** api 1009, web 1276, shared 389, db 3, e2e unitarios 6, y el E2E nuevo `password-reset.spec.ts`. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Prueba con Gmail y en dispositivo** (`smtp.gmail.com:587`, STARTTLS y contraseña de aplicación; HONOR, Android 16, APK debug instalada encima, servidor temporal con BD nueva por USB): llegan el correo de «Probar» (#124) y el del enlace, ninguno a spam. Pedido desde la app, contraseña cambiada con el enlace y login en la app con la nueva; la antigua da 401, no quedan enlaces pendientes ni sesiones anteriores y el token no sale en el log. Copia en `~/ikrive-backups/2026-12-22-pre-125/`; base de datos sin cambios (sha256) y ajustes de la app restaurados.
- **CI del PR:** E2E completos, imagen Docker y APK en verde.
- **Avisos aceptados:** un login con la contraseña antigua lanzado entre 1 y 3 ms después del restablecimiento puede dejar una sesión viva (→ #138); dos enlaces distintos de la misma cuenta usados a la vez funcionan los dos.
- **Backlog:** añadidas #138 `password-change-session-race` y #139 `signup-account-enumeration` (el registro cerrado revela si un correo tiene cuenta).
- **Gate 2:** «merge» → PR.

## 2026-12-22 — #127 plug-in-hybrid-api

- **Rama:** `feat/plug-in-hybrid-api`. Gate 1 aprobado sin cambios al spec.
- **Cambios:** cada repostaje guarda su `energy` (`fuel` o `electricity`); solo un `plugin_hybrid` admite ambas y el resto responde 400. Migración `0019_fuel_log_energy`: los repostajes de los eléctricos pasan a `electricity` y los demás quedan como `fuel`. `byEnergy` en las estadísticas (consumo, tramos, gasto y coste por km de cada energía); los totales `fuel` incluyen las cargas. El zip sigue en `formatVersion` 1 y uno antiguo toma la energía por defecto del vehículo. En CSV, las filas de Drivvo solo eléctricas y `sourceUnits.quantity: 'kwh'` entran como cargas en un PHEV. API y modo local comparten las reglas de `packages/shared`.
- **Decisiones del humano (Gate 1):** entre tipos que no son PHEV se reetiquetan los repostajes, como antes; salir de un PHEV con repostajes no admitidos da 400; los consumos se miden sobre todos los km entre llenos de cada energía; las filas mixtas de Drivvo se siguen rechazando.
- **Revisión:** APPROVED a la primera (`progress/review_plug-in-hybrid-api.md`).
- **Tests:** api 1032, web 1283, shared 420, db 3, e2e unitarios 6. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Sin probar:** los E2E y la imagen Docker (CI del PR) y el APK (previsto en #137).
- **Avisos aceptados:** hasta #128 la web muestra las cargas en litros y un error genérico al salir de PHEV: no publicar una versión entre #127 y #128. Los kWh ya apuntados como litros en un PHEV quedan como combustible y se corrigen con un PATCH de `energy`.
- **Posibles features:** cargas gratuitas (hoy el precio debe ser mayor que 0) y cargas sin odómetro.
- **Gate 2:** «merge» → PR.

## 2026-12-23 — #128 plug-in-hybrid-web

- **Rama:** `feat/plug-in-hybrid-web`. Gate 1 aprobado con un cambio: el error al cambiar el tipo de combustible no propone reetiquetar repostajes bien apuntados, porque convertiría kWh en litros.
- **Cambios:** en un PHEV, el formulario de repostaje pregunta si es combustible o carga (también al editar, sin perder los números, para corregir los kWh apuntados como litros), y la lista muestra la energía y la unidad de cada fila. Estadísticas con dos consumos medios, dos gráficos y el coste desglosado, según `byEnergy`; «Gasto por mes» suma ambos. El 400 al cambiar `fuelType` se explica en su campo. Solo web: sin cambios en la API, la base de datos ni `packages/`.
- **Fuera del spec:** `items-start` en la rejilla de «Identificación» del formulario del vehículo, para que un error largo no estire el campo vecino.
- **Revisión:** APPROVED a la primera (`progress/review_plug-in-hybrid-web.md`), con 25 mutaciones, todas detectadas.
- **Tests:** api 1032, web 1311, shared 420, db 3, e2e unitarios 6, y un E2E nuevo en `fuel-stats.spec.ts`. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Sin probar:** el resto de los E2E y la imagen Docker (CI del PR), Safari y Firefox, y la interfaz en inglés en pantalla. En la APK (#137): actualizar encima de una instalación local con datos (migración `0019`), añadir y corregir una carga con el teclado abierto, y las estadísticas.
- **Avisos aceptados:** en un móvil de 390×844, con una carga y un valor calculado, hay que desplazar el diálogo para llegar a «Guardar».
- **Backlog:** añadida #140 `csv-import-energy`.
- **Gate 2:** «merge» → PR.

## 2026-12-30 — #136 schedule-templates

- **Rama:** `feat/schedule-templates`. Gate 1 aprobado con un cambio: la sugerencia de batería se llama «Revisión de la batería de 12 V».
- **Cambios:** `suggestedSchedules` en `packages/shared` devuelve los mantenimientos sugeridos según tipo de vehículo, combustible y unidad. Página `/vehicles/:id/suggested-schedules`, que se abre tras crear un vehículo y desde la ficha («Ver sugerencias»), con nada marcado, intervalos y última vez editables y «Ahora no». Cada sugerencia crea un plan normal con la petición que ya existía, en serie; si una falla, se conservan las anteriores. Sin cambios en la API ni en la base de datos.
- **Decisiones del humano (Gate 1):** la tabla de intervalos, orientativa y sin fuente de fabricante; la última vez vacía cuenta desde hoy y no desde la compra; ITV cada 12 meses con la fecha de la última obligatoria; el título se guarda como texto en el idioma del usuario; los duplicados se avisan por categoría, sin bloquear.
- **Revisión:** APPROVED a la primera (`progress/review_schedule-templates.md`), con 25 mutaciones, todas detectadas.
- **Tests:** api 1032, web 1333, shared 429, db 3, e2e unitarios 6, y `vehicles.spec.ts` con un E2E nuevo. `pnpm harness --full` en verde, con 4 workers y un paquete a la vez.
- **Sin probar:** el resto de los E2E y la imagen Docker (CI del PR), el APK (#137), Safari y Firefox.
- **Avisos aceptados:** sin kilometraje, un plan al que se le quitan los meses y sin km de la última vez no avisa hasta vincularle un mantenimiento con km o editarlo; una respuesta perdida puede duplicar un plan al reintentar; la página se abre por URL directa en un vehículo vendido o archivado.
- **Backlog:** añadida #141 `security-dependency-updates`: con `better-auth` 1.7.16, un error inesperado del callback de OIDC deja `code` y `state` en el log.
- **Gate 2:** «merge» → PR.

## 2026-12-30 — #141 security-dependency-updates

- **Rama:** `feat/security-dependency-updates` (`sdd: false`, sin spec).
- **Cambios:** better-auth 1.7.16 en la API y la web; es-toolkit 1.54.0, tar 8.2.3 y minimatch 11.0.31 por overrides. better-auth 1.7.16 captura lo que lanza `onAPIError.onError` y su router escribía el error entero en `console.error`, con `code` y `state`. Ahora el router lo relanza (`onAPIError.throw`) y `handleAuthRequest` lo registra una vez, filtrado, y responde el mismo 500. Sin migración.
- **Decisiones:** better-auth se queda en 1.7.16, la primera versión corregida, porque las siguientes traen más cambios de comportamiento; tar sube a 8.2.1 como mínimo y no a 8.1.9, por otro aviso de gravedad baja.
- **Revisión:** APPROVED a la primera (`progress/review_security-dependency-updates.md`).
- **Tests:** api 1036, web 1333, shared 429, db 3, e2e unitarios 6, mobile 45. `pnpm harness --full` y `pnpm build` en verde.
- **Sin probar:** los E2E y la imagen Docker (CI del PR) y `cap sync`, que usa tar.
- **Avisos aceptados:** un fallo de better-auth fuera de su router responde un 500 con `null` en vez de `problem+json`, sin test que lo cubra.
- **Backlog:** añadida #142 `tooling-dependency-advisories` (parse5 y esbuild).
- **Gate 2:** «merge» → PR. El PR #140 de Dependabot lo cierra el humano.
