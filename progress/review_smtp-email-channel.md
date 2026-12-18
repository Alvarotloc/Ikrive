# Review — #124 smtp-email-channel

**Veredicto:** APPROVED

No hay hallazgos bloqueantes. Los avisos del final son opcionales.

## Trazabilidad requirements ↔ tests

He abierto y leído cada test. Abreviaturas: **canales** = `apps/api/test/notification-channels.test.ts`; **envío** = `apps/api/test/notification-channels-dispatch.test.ts`; **web** = `apps/web/src/features/notification-channels/`.

- R1: [x] `apps/api/test/config.test.ts:147` (`SMTP` es `null` sin variables y con todas en blanco)
- R2: [x] `config.test.ts:176` (nombra la que falta y ninguna otra); `job-cli.test.ts:230` (el job no arranca ni crea la BD)
- R3: [x] `config.test.ts:192`
- R4: [x] `config.test.ts:199` (22 valores no válidos; el mensaje nombra la variable y no lleva el valor ni los secretos)
- R5: [x] `config.test.ts:228` (8 combinaciones)
- R6: [x] envío `:222` (un correo por aviso; tras cambiar el email en la BD, va al nuevo); `job-cli.test.ts:203`
- R7: [x] `apps/api/test/mailer.test.ts:35`; envío `:222` (asunto, cuerpo y enlace absoluto, en es y en)
- R8: [x] canales `:293` (200, cuerpo y correo recibido)
- R9: [x] canales `:329`; envío `:265` (el webhook se envía y solo falla el canal de correo)
- R10: [x] canales `:293` (parte de un `lastError` guardado)
- R11: [x] `mailer.test.ts:83` (mensaje, constante de 10000 y socket cerrado). Sin `signal` fallaría: el siguiente timeout de nodemailer es mucho mayor que el del test
- R12: [x] `mailer.test.ts:63` (igualdad exacta con texto que incluye usuario, host y dirección; sin `cause`)
- R13: [x] `mailer.test.ts:94` (el servidor solo recibe `EHLO` y `STARTTLS`) y `:122`
- R14: [x] `mailer.test.ts:104` (un solo `RCPT`, sin `Bcc` ni `Cc`, cuerpo intacto)
- R15: [x] canales `:293` (201 y cuerpo entero); `packages/shared/src/schemas/notification-channels.test.ts:27`
- R16: [x] canales `:342` (409 problem+json y 0 filas)
- R17: [x] canales `:356`; envío `:265` con `mailer: null`
- R18: [x] canales `:356` (listar, desactivar, activar y borrar, con la fila en BD)
- R19: [x] `client-config.test.ts:12` y `:21` (cuerpo entero con `toEqual`)
- R20: [x] canales `:386` (ver abajo)
- R21: [x] `packages/shared/src/domain/data-export-builder.test.ts:432`; `data-import.test.ts:1290`
- R22: [x] `data-import.test.ts:1290` (con y sin SMTP, fila en la cuenta que importa)
- R23, R25: [x] web `channel-form.test.tsx:164` (opción, dirección, ningún campo de texto y cuerpo enviado)
- R24: [x] web `channel-form.test.tsx:196` (`false`, cargando y 500)
- R26: [x] web `channels-section.test.tsx:198`; `form.test.ts:108`
- R27: [x] `apps/web/src/features/mobile/local-mode.test.tsx:367` (sin cambios)
- R28: [x] `config-docs.test.ts:47` (el ejemplo de la guía se carga con `loadConfig`)
- R29: [x] `apps/web/src/i18n/locales.test.ts:31` y `:89` (sin cambios)

## Tasks

- T1..T18: [x]

## Comprobaciones de los puntos pedidos

Con scripts en el scratchpad que importan el código del repo, contra servidores falsos en 127.0.0.1.

- **Errores (R12).** 16 fallos distintos: saludo no válido, 554, 550 de varias líneas, 421, rechazo tras `DATA`, `AUTH` sin código, cierre a mitad, DNS, TLS… Siempre sale un código, nunca texto, credenciales, host ni dirección de correo (única salvedad: aviso 3). El error nuevo no lleva `cause`, el logger de nodemailer está apagado y el dispatcher y los jobs no registran el error.
- **Timeout (R11).** También corta con el servidor callado en `AUTH` y tras `DATA`. En todos los casos quedan 0 conexiones abiertas.
- **STARTTLS (R13).** Sin anunciarlo, rechazado o con `EHLO` rechazado, no sale ni `AUTH` ni `MAIL`.
- **Cabeceras (R14).** Un nombre de remitente con caracteres de control viaja codificado. Un destinatario con `\r\nRCPT TO:` o con una lista produce un solo `RCPT`; además, el registro rechaza con 400 los emails con `,`, `;`, `>` o comillas que he probado.
- **R20.** El límite por ruta se añade detrás del `authenticate` del plugin y usa un contador propio. `app.ts` no cambia el límite global ni su `allowList`: las demás rutas de la API siguen en 300 por minuto y la SPA sin límite. El test fallaría con un límite por IP (cambia en cada petición) o por canal (reparte entre dos), y también si corriera antes de autenticar (`currentUser` lanzaría).
- **`SMTP_HOST` y `SMTP_FROM`.** Se aceptan IPv6 sin corchetes y con zona. Se rechazan corchetes, puerto, espacios, saltos de línea y varias direcciones separadas con `,` o `;`. Ningún mensaje muestra valores.
- **Documentación.** Variables, valores por defecto, deducción de puerto y cifrado, límite y aviso del zip coinciden con el código (salvedad: aviso 2).

**Los dos detalles del implementer no requieren cambio de código:**

- `SMTP_PASSWORD` sin espacios en los extremos: es lo que fija `design.md` (`optionalText`) y lo mismo que hace `OIDC_CLIENT_SECRET`. Basta con documentarlo (aviso 1).
- Envío sin autenticarse si el servidor no anuncia `AUTH`: confirmado. Las credenciales no salen, ningún requirement lo prohíbe y un servidor que las exija rechaza el correo con un código visible. Basta con documentarlo (aviso 1).

## Checkpoints

- C1: [x] `pnpm harness` en verde, una feature activa y rama correcta
- C2: [x]
- C3: [x] El diff se ciñe a `design.md` y `tasks.md`. Los dos tests de `features/reports` solo añaden `emailEnabled` a la respuesta simulada
- C4: [x] Sin migración: `type` es `text NOT NULL` sin `CHECK`
- C5: [x]
- C6: [x] `pnpm harness --full` lo ejecutó el leader sobre este árbol, en verde según su mensaje; **no lo he repetido**, por indicación suya. He ejecutado 7 ficheros de la API (`mailer`, `config`, `config-docs`, `client-config`, `job-cli` y los dos de canales) con `--maxWorkers=4`: 69 tests en verde. Los tests web, los de `packages/shared` y `data-import` los he leído, no ejecutado. Las 12 capturas existen; he abierto dos (diálogo en claro y fila con error en móvil oscuro) y son correctas
- C7: [x]

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. `docs/self-hosting.md`, sección «Correo (SMTP)»: convendría una frase para cada detalle del implementer: los espacios de los extremos de `SMTP_PASSWORD` se ignoran, y si el servidor no anuncia `AUTH`, Ikrive envía sin autenticarse.
2. `docs/self-hosting.md`, tabla de errores: faltan `SMTP connection failed: ECONNECTION` (el servidor cierra la conexión a mitad), `EPROTOCOL` (lo que responde no es SMTP) y `EAUTH` (respuesta de autenticación sin código). Los tres los he obtenido en las pruebas. Con una fila genérica bastaría.
3. `apps/api/src/lib/mailer.ts:46`: `ENHANCED_CODE` toma por código extendido el principio de una IP cuyo primer número tiene una cifra: `554 1.2.3.4 blocked` se guarda como `SMTP 554 1.2.3`. Es improbable y no revela una dirección completa. Se evita exigiendo `[245]` al principio y que no siga otro punto.
4. `apps/api/src/config.ts`: `SMTP_FROM` rechaza un nombre con `@` (`Ikrive @ casa <…>`) y los dominios con acentos, que hay que escribir en punycode; `SMTP_HOST` rechaza el punto final (`smtp.example.com.`). El arranque falla con un mensaje claro, pero la guía no lo dice.
5. `POST /notification-channels/:id/test` sin sesión responde 401 sin ningún límite, ni siquiera el global. Está previsto en `design.md` §3 y no envía nada.
6. Los E2E y la imagen Docker no se han ejecutado; `design.md` deja la imagen para la CI del PR.

## Cambios requeridos

Ninguno.
