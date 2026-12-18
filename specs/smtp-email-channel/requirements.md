# Requirements — smtp-email-channel

> Feature 124 (fase 11). Canal de notificación por correo, con un servidor SMTP que configura el admin por entorno.
> «Con SMTP» = `SMTP_HOST` y `SMTP_FROM` definidas y toda la configuración `SMTP_*` válida. «Sin SMTP» = ninguna variable `SMTP_*` definida; una en blanco cuenta como no definida. «Canal de correo» = canal de tipo `email`.

## Configuración

## R1
MIENTRAS no haya ninguna variable `SMTP_*` definida, el sistema DEBE arrancar con el correo desactivado.

## R2
SI hay alguna variable `SMTP_*` definida y falta `SMTP_HOST` o `SMTP_FROM` ENTONCES el servidor y los jobs DEBEN negarse a arrancar con un error que nombre cada variable que falta.

## R3
SI se define solo una de `SMTP_USER` y `SMTP_PASSWORD` ENTONCES el servidor y los jobs DEBEN negarse a arrancar con un error que nombre la que falta.

## R4
SI `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` o `SMTP_FROM` tienen un valor no válido ENTONCES el servidor y los jobs DEBEN negarse a arrancar con un error que nombre la variable y no muestre ningún valor.

## R5
DONDE `SMTP_PORT` o `SMTP_SECURITY` no estén definidas, el sistema DEBE deducirlas: sin ninguna, puerto 587 y `starttls`; con puerto 465, `tls`; con otro puerto, `starttls`; con `tls` y sin puerto, 465; con `starttls` o `none` y sin puerto, 587.

## Envío

## R6
CUANDO se crean avisos para un usuario con un canal de correo activo, el sistema con SMTP DEBE enviar por SMTP un correo por aviso, solo a la dirección de la cuenta en ese momento.

## R7
El correo DEBE ser de texto plano, con el título del aviso como asunto y, en el cuerpo, su texto y su enlace absoluto, en el idioma del usuario.

## R8
CUANDO el usuario prueba un canal de correo con SMTP, la API DEBE enviar el mensaje de prueba y responder 200 `{ ok: true, error: null }`.

## R9
SI un envío por correo falla ENTONCES el sistema DEBE guardar el error en `lastError` del canal, sin impedir los envíos de los demás canales.

## R10
CUANDO un envío por correo termina bien, el sistema DEBE borrar el `lastError` del canal.

## R11
SI el servidor SMTP no completa el envío en 10 s ENTONCES el sistema DEBE cerrar la conexión y fallar con `Timeout after 10000 ms`.

## R12
El error de un envío por correo NO DEBE contener texto libre del servidor SMTP, credenciales, host ni direcciones.

## R13
SI `SMTP_SECURITY` es `starttls` y el servidor SMTP no acepta STARTTLS ENTONCES el sistema DEBE fallar sin enviar las credenciales ni el mensaje.

## R14
SI el título de un aviso contiene saltos de línea ENTONCES el sistema NO DEBE añadir por ellos cabeceras ni destinatarios al correo.

## API

## R15
CUANDO un usuario con sesión crea un canal `{ type: 'email', config: {} }` con SMTP, la API DEBE responder 201 con el canal, con `hasToken: false` y `config: {}`.

## R16
SI se crea un canal de correo sin SMTP ENTONCES la API DEBE responder 409 `application/problem+json` sin guardar nada.

## R17
SI se envía o se prueba un canal de correo guardado cuando ya no hay SMTP ENTONCES el sistema DEBE tratarlo como un envío fallido con el error `SMTP is not configured on this server`.

## R18
MIENTRAS no haya SMTP, la API DEBE seguir permitiendo listar, activar, desactivar y borrar los canales de correo guardados.

## R19
`GET /api/config` DEBE indicar en `emailEnabled` si hay SMTP, sin ningún otro dato de la configuración SMTP.

## R20
SI un mismo usuario pide más de 10 pruebas de canal en un minuto, aunque sea desde IP distintas, ENTONCES la API DEBE responder 429 sin enviar nada.

## Export e import

## R21
CUANDO el usuario exporta sus datos, el export DEBE incluir sus canales de correo sin ninguna dirección.

## R22
CUANDO se importa un export con canales de correo, la API DEBE crearlos en la cuenta que importa, haya o no SMTP.

## Web

## R23
MIENTRAS `emailEnabled` es `true`, el formulario de canal nuevo DEBE ofrecer el tipo «Correo».

## R24
MIENTRAS `emailEnabled` no es `true` (sin SMTP, cargando o con error), el formulario de canal nuevo NO DEBE ofrecer el tipo «Correo».

## R25
CUANDO el usuario elige «Correo», el formulario DEBE mostrar la dirección de la cuenta como destino, sin ningún campo que rellenar.

## R26
La lista de canales DEBE mostrar los de correo con la dirección de la cuenta y sin botón de editar.

## R27
MIENTRAS la app está en modo local, Ajustes NO DEBE mostrar los canales de notificación, incluido el de correo.

## Documentación y textos

## R28
`docs/self-hosting.md` DEBE documentar cada variable `SMTP_*`, un ejemplo completo y el significado de los errores de envío.

## R29
El sistema DEBE tener todos los textos nuevos en `es.json` y en `en.json`.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Con `SMTP_*`, el usuario añade un canal de correo, lo prueba y recibe los avisos | R5, R6, R7, R8, R15, R19, R23, R25, R26 |
| Sin SMTP, el canal de correo no se ofrece | R1, R16, R17, R18, R19, R24, R27 |
| Un fallo de envío se guarda como último error del canal | R9, R10, R11, R12, R17 |
| Tests con un servidor SMTP falso cubren envío y error | R6, R7, R8, R9, R11, R12, R13, R14 |
| `docs/self-hosting.md` documenta la configuración | R2, R3, R4, R5, R28 |
| Todos los textos existen en es y en | R29 |
| `pnpm harness --full` pasa en verde | Última task de `tasks.md` |

No salen del acceptance: R20 (decisión 2 de `design.md`) y R21–R22 (el export ya incluye todos los canales, así que el tipo nuevo tiene que definirse ahí).
