# Design — smtp-email-channel

«Medido» = comprobado con nodemailer 10.6.7 contra servidores falsos, en un script fuera del repo.

**Resumen:** un módulo `lib/mailer.ts` envía correo por SMTP y no sabe nada de canales. El dispatcher lo recibe ya construido y lo usa para los canales `email`; los demás siguen con `fetch`. El destino es siempre el correo de la cuenta. No hay migración.

## Decisiones a validar (Gate 1)

| # | Decisión | Recomendación y motivo |
|---|---|---|
| 1 | **Destino: solo el correo de la cuenta**, sin dirección libre. | Con una dirección libre, cualquier usuario escribiría a terceros con el servidor y la reputación del admin. Coste: quien quiera los avisos en otro buzón tiene que reenviarlos desde su correo. |
| 2 | **Límite de 10 pruebas por minuto y usuario** en `POST /notification-channels/:id/test`, para todos los tipos. No está en el acceptance. | Incluirlo. Ikrive no verifica los emails al registrarse: con el registro abierto, alguien puede crear una cuenta con el correo de otra persona y usar «Probar» para llenarle el buzón (hoy, hasta 300 por minuto). Por usuario y no por IP (cambio de Gate 1): con `trustProxy: true` la IP sale de `X-Forwarded-For`, que el cliente puede falsear. Quitarlo elimina R20. |
| 3 | **Una configuración incompleta o no válida impide arrancar**, también los jobs. | Igual que OIDC. La alternativa, ignorarla con un aviso en el log, deja al admin sin correo y sin saberlo. |
| 4 | **Crear un canal de correo sin SMTP: 409.** | El cuerpo es válido y lo que lo impide es el estado del servidor. La web no llega a este caso. |
| 5 | **Si se quita SMTP, los canales guardados se conservan** y cada envío falla con `SMTP is not configured on this server`. | El usuario ve por qué no le llegan avisos, y al volver SMTP funcionan solos. Saltarlos en silencio lo ocultaría; borrarlos perdería su elección. |
| 6 | **`lastError` solo lleva códigos** (`SMTP 535 5.7.8`), no el texto del servidor. | Lo ve cualquier usuario y ese texto puede incluir el usuario SMTP, el host o la IP interna. El admin tiene la tabla de errores en la guía. |
| 7 | **Correo solo en texto plano.** | Los clientes ya convierten la URL en enlace. El HTML añade plantilla, escapado y pruebas en clientes sin aportar datos. |
| 8 | **STARTTLS obligatorio por defecto**; sin cifrado solo con `SMTP_SECURITY=none` explícito. | El modo oportunista enviaría la contraseña en claro si alguien quita STARTTLS de la respuesta. |
| 9 | **Se permiten varios canales de correo**, como con los demás tipos. | Duplicaría correos, pero el usuario lo ve en la lista y lo borra. Impedirlo añade otra regla a la API, al import y a la web. |

No hacen falta pruebas de carga. La imagen Docker no se construye en local: la CI del PR ejecuta el smoke test y el límite de tamaño.

## 1. Configuración (`apps/api/src/config.ts`)

| Variable | Por defecto | Validación |
|---|---|---|
| `SMTP_HOST` | — | Nombre o IP, sin esquema, puerto ni espacios. Obligatoria |
| `SMTP_PORT` | 587, o 465 con `tls` | Entero de 1 a 65535 |
| `SMTP_SECURITY` | `tls` con el puerto 465; si no, `starttls` | `starttls`, `tls` (implícito) o `none` |
| `SMTP_USER` / `SMTP_PASSWORD` | — | Las dos o ninguna. Sin ellas no hay autenticación |
| `SMTP_FROM` | — | `ikrive@example.com` o `Ikrive <ikrive@example.com>`, una sola dirección. Obligatoria. Sin nombre se usa `Ikrive` |

- Sigue el patrón de `parseOidc`: todas son `optionalText`, `parseSmtp(env, ctx)` añade un issue por problema, sin valores en los mensajes, y `envSchema` cambia las variables sueltas por `SMTP: SmtpConfig | null`.
- **«Configurado» = `config.SMTP !== null`.** No se conecta al arrancar: un SMTP caído no debe retrasar ni impedir el arranque. El botón «Probar» comprueba la conexión.
- El certificado se valida siempre. Para una CA propia, la guía indica `NODE_EXTRA_CA_CERTS`.
- **Descartado:** `SMTP_SECURE=true|false`, como en nodemailer. No distingue STARTTLS obligatorio, oportunista y sin cifrar. También una única `SMTP_URL`: obliga a codificar la contraseña en la URL.

## 2. Transporte (`apps/api/src/lib/mailer.ts`, nuevo)

```ts
export interface SmtpConfig {           // en config.ts
  host: string; port: number; security: 'starttls' | 'tls' | 'none';
  auth: { user: string; pass: string } | null;
  from: { name: string; address: string };
}
export interface MailMessage { to: string; subject: string; text: string }
export interface Mailer { send(message: MailMessage): Promise<void> }   // rechaza con un error corto y guardable
export const MAIL_TIMEOUT_MS = 10_000;
export function transportOptions(config: SmtpConfig): SMTPTransport.Options;  // pura
export function createMailer(config: SmtpConfig | null, options?: { timeoutMs?: number }): Mailer | null;
```

- `tls` → `secure: true`; `starttls` → `requireTLS: true`; `none` → `ignoreTLS: true`.
- Una conexión por correo, sin pool: son pocos envíos y no deja conexiones abiertas al parar el servidor.
- **Timeout:** `signal: AbortSignal.timeout(timeoutMs)` en `sendMail` cubre el envío entero y cierra el socket (medido). Los timeouts propios de nodemailer son por fase.
- `from` y `to` van como objetos `{ name, address }`, no como texto que haya que interpretar. Nodemailer codifica un asunto con `\r\nBcc:` como texto, sin crear la cabecera (medido); R14 lo fija. `disableFileAccess` y `disableUrlAccess` activados, y cabecera `Auto-Submitted: auto-generated` para evitar respuestas automáticas.

**Errores**, en este orden:

| Error de nodemailer | Mensaje guardado |
|---|---|
| `EABORT` o `ETIMEDOUT` | `Timeout after 10000 ms` |
| `ETLS` | `SMTP STARTTLS failed` |
| Con `responseCode` | `SMTP 535 5.7.8` (el código extendido, solo si `response` lo trae) |
| Resto | `SMTP connection failed: <código>`: el del sistema si el mensaje empieza por `<syscall> E…` (`ECONNREFUSED`, `ENOTFOUND`); si no, `error.code` (`ESOCKET` con un certificado no válido o TLS contra un puerto sin TLS) |

**Reutilizable:** #125 podrá usar el mismo `Mailer` y `config.SMTP` para saber si hay correo. Aquí no se añade nada para ella.

## 3. Canal de correo (`modules/notification-channels/`)

- `channels.ts`: `buildChannelRequest` y `createChannel` pasan a aceptar `HttpChannelConfig = Exclude<NotificationChannelConfig, { type: 'email' }>`. Su código no cambia.
- `email.ts` (nuevo): `createEmailChannel({ mailer: Mailer | null, to: string }): NotificationChannel`. Asunto = `title`; texto = `body`, más una línea en blanco y `link` si lo hay. Con `mailer: null` rechaza con `SMTP_NOT_CONFIGURED`. Los textos y el idioma salen de `messages.ts`, sin cambios.
- `repository.ts`: `findUserEmail(userId)`.
- `dispatcher.ts`: nueva dependencia **obligatoria** `mailer: Mailer | null`, para que TypeScript señale a quien la olvide. `deliver` elige el canal según `type`; el recuento y `lastError` no cambian.
- `service.ts`: nueva dependencia `emailEnabled: boolean`; `create` lanza `ConflictError('Email channels need SMTP, which is not configured on this server')`. `update` y `remove` no la miran.
- `routes.ts`: en la prueba, `config: { rateLimit: { max: 10, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (request) => currentUser(request).id } }`. Con `preHandler` el límite corre después de `app.authenticate`, cuando ya se conoce el usuario. Sustituye en esta ruta al límite global por IP; las peticiones sin sesión reciben 401 sin contar ni enviar nada.
- `createMailer(config.SMTP)` se llama donde se crea cada dispatcher: `app.ts`, `server.ts` y `jobs/cli.ts`.
- **Descartado:** meter el correo en `buildChannelRequest` con una URL `smtp://` o un `fetch` falso. SMTP no es petición y respuesta, y el módulo no serviría fuera de los canales.

## 4. Esquemas, BD, export e import

- `packages/shared`: `'email'` al final de `NOTIFICATION_CHANNEL_TYPES`; `emailConfigSchema = z.object({})` en las cuatro uniones de `notification-channels.ts` y en las dos piezas de `data-export.ts`. La dirección no se guarda: se lee de la cuenta en cada envío.
- `clientConfigSchema.emailEnabled: boolean`; `false` en `LOCAL_CLIENT_CONFIG`.
- **Sin migración:** `type` es `text NOT NULL` sin `CHECK` (`0006_notification_channels.sql`); el enum solo existe en TypeScript.
- **Import:** `channelRow` acepta el canal sin cambios, porque no necesita token. Sin SMTP se importa igual y se aplica la decisión 5. `formatVersion` sigue en 1; una versión anterior rechaza con 400 un zip con un canal de correo, y se documenta.
- OpenAPI se genera de los esquemas.

## 5. Contrato HTTP

| Ruta | Cambio |
|---|---|
| `GET /api/config` | Añade `emailEnabled` |
| `POST /api/notification-channels` | Acepta `{ type: 'email', enabled?, config: {} }` → 201; sin SMTP, 409 |
| `PATCH /api/notification-channels/:id` | Acepta `{ type: 'email', enabled?, config? }` |
| `POST /api/notification-channels/:id/test` | 429 a partir de la prueba 11 del mismo usuario en un minuto; sin SMTP, 200 `{ ok: false, error }` |

**Descartado:** anunciar el correo en `/public/auth-config`. Es pública, y los canales solo se ven con sesión.

## 6. Web (`features/notification-channels/`)

- `form.ts`: `CHANNEL_FIELDS.email = []`; `channelSummary(channel, accountEmail)` devuelve la dirección para `email`.
- `channel-form.tsx`: `useQuery(clientConfigQuery)` y filtro del tipo `email` si `emailEnabled !== true`. Con `email` elegido, un párrafo «Los avisos se enviarán a ana@example.com, el correo de tu cuenta.» La dirección sale de `meQuery`.
- `channels-section.tsx`: sin lápiz en los canales `email`. `useQuery({ ...meQuery, enabled: channel.type === 'email' })`.
- La configuración se pide al abrir el diálogo y no al entrar en Ajustes, así que «Correo» puede aparecer un instante después. A cambio no cambian los tests que abren `/settings`.
- i18n: `types.email` («Correo» / «Email») y `emailTarget`. La descripción de la tarjeta no cambia, para no anunciar el correo donde no está disponible.
- Carga, error, móvil y modo oscuro: los de los canales actuales. El modo local ya oculta la tarjeta.

## 7. Dependencia y servidor falso

- **nodemailer `^10.6.7`**: licencia MIT-0, sin dependencias, Node ≥ 20 y tipos incluidos desde la v10 (`@types/nodemailer` sobra).
- **Imagen:** se empaqueta con tsup y solo importa módulos de Node (medido con esbuild: 450 KB sin minificar). No va en `RUNTIME_EXTERNALS`; `build.test.ts` lo comprueba.
- **Servidor falso:** `apps/api/test/smtp-server.ts`, propio sobre `node:net` (~80 líneas). Escucha en `127.0.0.1` con puerto 0, guarda los comandos y los correos decodificados, y permite fijar la respuesta a `AUTH`, `RCPT` y `STARTTLS` o no contestar. Los tests usan el `Mailer` real con `SMTP_HOST=127.0.0.1` y `SMTP_SECURITY=none`, así que `buildApp` no necesita otro punto de inyección.
- **Descartados:** escribir el cliente SMTP a mano (autenticación, MIME y TLS son fáciles de hacer mal) y `smtp-server` para los tests (otra dependencia, fijada a una versión exacta de nodemailer, para cinco comandos).

## Riesgos

- El email de la cuenta no está verificado: los avisos pueden ir a un tercero si alguien se registra con su dirección. Lo limitan la decisión 2, los jobs (sin avisos repetidos) y `DISABLE_SIGNUP`.
- TLS implícito y el certificado no se prueban de extremo a extremo en la suite: `transportOptions` se prueba como función pura. Se comprobó a mano que un certificado autofirmado se rechaza.
- `sent` significa que el servidor SMTP aceptó el correo, no que haya llegado.

## Fuera de alcance

Recuperar la contraseña (#125), dirección libre o verificada, HTML, OAuth2, DKIM, reintentos y cola, y configurar SMTP desde la web.
