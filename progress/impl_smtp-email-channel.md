# impl: smtp-email-channel (#124)

T1–T18 hechas. Ningún requirement cambia. Sin migración y sin commits.

## Archivos

| Archivo | Cambio |
|---|---|
| `apps/api/package.json`, `pnpm-lock.yaml` | `nodemailer ^10.6.7`, sin dependencias propias |
| `apps/api/src/config.ts` | Variables `SMTP_*`, `SmtpConfig` y `parseSmtp`; `config.SMTP` |
| `apps/api/src/lib/mailer.ts` | Nuevo: `createMailer`, `transportOptions`, `MAIL_TIMEOUT_MS` y los errores guardables |
| `apps/api/src/modules/notification-channels/email.ts` | Nuevo: `createEmailChannel` y `SMTP_NOT_CONFIGURED` |
| `.../notification-channels/{channels,dispatcher,repository,service,routes}.ts` | `HttpChannelConfig`, `mailer` obligatorio en el dispatcher, `findUserEmail`, 409 sin SMTP y límite de pruebas por usuario |
| `apps/api/src/{app,server}.ts`, `jobs/cli.ts`, `modules/client-config/routes.ts` | Conexión del `mailer` y `emailEnabled` |
| `packages/shared/src/enums.ts`, `schemas/{common,notification-channels,data-export}.ts` | Tipo `email`, `emailConfigSchema` y `emailEnabled` |
| `apps/web/src/features/notification-channels/{form.ts,channel-form.tsx,channels-section.tsx}` | Tipo «Correo», dirección de la cuenta y fila sin lápiz |
| `apps/web/src/i18n/locales/{es,en}.json` | `types.email` y `emailTarget` |
| `apps/web/src/lib/data-source/local/index.ts` | `emailEnabled: false` |
| `docs/{self-hosting,PLAN,mobile}.md`, `.env.example`, `CHANGELOG.md`, `README.md`, `README.es.md` | Documentación |
| `apps/api/test/smtp-server.ts`, `mailer.test.ts` | Nuevos: servidor SMTP falso en 127.0.0.1 y tests del envío |
| Resto de tests | Los de `tasks.md`. Además, `channels.test.ts` (solo el tipo) y `emailEnabled` en las respuestas de `GET /config` de `report-shares-section.test.tsx` y `sale-report-dialog.test.tsx` |

## Trazabilidad

Abreviaturas: **config** = `apps/api/test/config.test.ts` › `SMTP`; **mailer** = `apps/api/test/mailer.test.ts`; **canales** = `apps/api/test/notification-channels.test.ts`; **envío** = `apps/api/test/notification-channels-dispatch.test.ts`; **job** = `apps/api/test/job-cli.test.ts`; **form**, **diálogo** y **lista** = `form.test.ts`, `channel-form.test.tsx` y `channels-section.test.tsx` de `apps/web/src/features/notification-channels/`.

| R | Test |
|---|---|
| R1 | config › `leaves SMTP off without variables` |
| R2 | config › `rejects an incomplete SMTP configuration naming the missing variables`; job › `rejects an incomplete SMTP configuration` |
| R3 | config › `needs the SMTP user and password together` |
| R4 | config › `rejects invalid SMTP values without showing them` |
| R5 | config › `derives the SMTP port and security from each other` |
| R6 | envío › `mails each notification to the account address in its language`; job › `sends email channels with the SMTP settings` |
| R7 | mailer › `sends a plain text mail`; envío › `mails each notification…` |
| R8 | canales › `creates and tests an email channel` |
| R9 | canales › `stores the SMTP error of a failed test`; envío › `a failing email channel does not stop the others` |
| R10 | canales › `creates and tests an email channel` (parte de un `lastError` anterior) |
| R11 | mailer › `gives up after the timeout and closes the connection` |
| R12 | mailer › `reports SMTP errors without the server text` |
| R13 | mailer › `sends nothing without STARTTLS`, `maps each security mode to the transport options` |
| R14 | mailer › `keeps line breaks in the subject out of the headers` |
| R15 | canales › `creates and tests an email channel`; `packages/shared/src/schemas/notification-channels.test.ts` › `accepts an email channel without config fields` |
| R16 | canales › `rejects an email channel without SMTP` |
| R17 | canales › `keeps stored email channels usable without SMTP`; envío › `a failing email channel…` (con `mailer: null`) |
| R18 | canales › `keeps stored email channels usable without SMTP` |
| R19 | `apps/api/test/client-config.test.ts` › `returns the upload limit and flags a local BASE_URL`, `tells whether there is SMTP and nothing else about it` |
| R20 | canales › `limits the test sends per user` |
| R21 | `packages/shared/src/domain/data-export-builder.test.ts` › `exports an email channel without an address`; `apps/api/test/data-import.test.ts` › `imports email channels with and without SMTP` |
| R22 | `apps/api/test/data-import.test.ts` › `imports email channels with and without SMTP` |
| R23, R25 | diálogo › `offers and creates an email channel`; form › `builds the create body for each type` |
| R24 | diálogo › `does not offer email without SMTP` (`off`, `loading`, `failing`) |
| R26 | lista › `lists an email channel with the account address and no edit button`; form › `summarises each channel type` |
| R27 | `apps/web/src/features/mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` (sin cambios) |
| R28 | `apps/api/test/config-docs.test.ts` › `documents the SMTP setup`, `documents every environment variable` |
| R29 | `apps/web/src/i18n/locales.test.ts` › `es and en define the same keys`, `defines a label for every notification channel type` (sin cambios) |

**R20 (cambio de Gate 1):** un usuario hace 10 pruebas repartidas entre dos canales, cada una con otra IP en `X-Forwarded-For`. La 11, con una IP nueva, recibe 429 y no envía nada. Otro usuario prueba desde esa misma IP y recibe 200. Sin sesión, 401.

## Verificación

| Orden | Resultado |
|---|---|
| `VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full` | Verde, una sola pasada: lint, typecheck y tests |
| `pnpm db:generate` | `No schema changes, nothing to migrate` |

Tests de esa pasada: api 987, web 1212, shared 389, móvil 45, y 6 y 3 en los otros dos paquetes. Todos pasan. `build.test.ts`, que comprueba el bundle de la API, va incluido.

**Tope de CPU:** `pnpm harness --full` lanza `pnpm -r test`, que por defecto ejecuta varios paquetes a la vez. Las dos variables lo limitan a un paquete y 4 workers. La primera la lee Vitest y tiene prioridad sobre su configuración. La segunda tiene que llevar el prefijo `pnpm_config_`: con `npm_config_`, pnpm 11 la ignora. Durante el desarrollo solo se lanzaron los ficheros afectados, con `--maxWorkers=4`.

**Comprobado a mano** contra servidores locales con un certificado autofirmado, fuera de la suite:

| Caso | Error |
|---|---|
| `starttls` o `tls` con el certificado no válido | `SMTP connection failed: ESOCKET` |
| `tls` contra un puerto sin TLS | `SMTP connection failed: ESOCKET` |
| `starttls` contra un puerto con TLS implícito | `Timeout after … ms` |

La tabla de errores de la guía recoge estos casos.

**No ejecutado:** los E2E, que no cubren los canales y no están en `tasks.md`, y la imagen Docker, que según `design.md` queda para la CI del PR.

## Revisión visual (T17)

Con `pnpm dev`, un `DATA_DIR` temporal nuevo y un SMTP falso en 127.0.0.1. Sin errores en la consola ni desbordamiento horizontal. Capturas en `/tmp/claude-1000/s/353246183284/scratchpad/smtp-visual2-nbRUD9/shots/`:

| | Claro | Oscuro | Móvil claro | Móvil oscuro |
|---|---|---|---|---|
| Diálogo | `dialogo-claro.png` | `dialogo-oscuro.png` | `dialogo-movil-claro.png` | `dialogo-movil-oscuro.png` |
| Fila | `fila-claro.png` | `fila-oscuro.png` | `fila-movil-claro.png` | `fila-movil-oscuro.png` |
| Fila con error | `fila-error-claro.png` | `fila-error-oscuro.png` | `fila-error-movil-claro.png` | `fila-error-movil-oscuro.png` |

El modo oscuro se activó poniendo en la página la clase `dark`, la misma que pone `applyTheme`. Los servidores se pararon por PID y los puertos quedaron libres.

## Desviaciones del spec

Ninguna de comportamiento. Detalles que conviene conocer al revisar:

- **Tests de más:** `reads a complete SMTP configuration`, `is off without configuration` y `sends without credentials when there are none`.
- **Accesibilidad:** la frase con la dirección es también la descripción accesible del selector de tipo. El spec no lo pedía.
- **`SMTP_PASSWORD` pierde los espacios del principio y del final**, porque `design.md` pide `optionalText` para todas las variables. La guía no lo dice.
- **Si el servidor no anuncia `AUTH`**, nodemailer envía sin autenticarse aunque haya credenciales. Lo he visto leyendo su código; no hay test.
- **La bitácora de `progress/current.md` no se ha tocado**, por indicación del leader.
