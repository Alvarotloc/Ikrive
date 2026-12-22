# Requirements — password-reset-email

> Feature 125 (fase 11). «He olvidado mi contraseña» por correo, solo con SMTP configurado.
> «Petición» = `POST /api/auth/request-password-reset`. «Restablecimiento» = `POST /api/auth/reset-password`. «Enlace» = el que llega por correo. «Con SMTP» = `config.SMTP !== null`.

## API: disponibilidad

## R1
MIENTRAS no hay SMTP configurado, la API DEBE responder 404 a la petición y al restablecimiento.

## R2
El sistema DEBE indicar en `GET /api/public/auth-config`, con el booleano `passwordReset`, si hay SMTP configurado.

## R3
La API DEBE responder 404 a `GET /api/auth/reset-password/:token`, con SMTP y sin él.

## API: petición

## R4
CUANDO llega una petición con SMTP y el correo de una cuenta activa con contraseña, la API DEBE enviar a la dirección de la cuenta un correo con un enlace.

## R5
CUANDO llega una petición con un correo bien formado, la API DEBE responder el mismo estado y el mismo cuerpo exista o no la cuenta, esté o no desactivada, y se envíe o no el correo.

## R6
CUANDO llega una petición, la API DEBE responder sin esperar al envío del correo y nunca antes de 300 ms.

## R7
SI el envío del correo falla ENTONCES la API DEBE registrar en el log el motivo, sin la dirección ni el token, y anular ese enlace.

## R8
SI la cuenta está desactivada ENTONCES la API NO DEBE enviar el correo ni dejar un token guardado.

## R9
SI la cuenta no tiene contraseña (solo entra con OIDC) ENTONCES la API NO DEBE enviar el correo ni dejar un token guardado.

## R10
SI la cuenta ya tiene 3 enlaces vigentes ENTONCES la API NO DEBE enviar otro ni invalidar los que tiene.

## R11
El enlace DEBE ser `<BASE_URL>/reset-password#token=<token>`, sin que lo cambien `Host`, `X-Forwarded-Host` ni `redirectTo`.

## R12
El correo DEBE ir en el idioma guardado en los ajustes de la cuenta e indicar la caducidad y qué hacer si no se ha pedido.

## R13
SI en producción llegan más de 3 peticiones desde la misma IP con menos de 60 s entre ellas ENTONCES la API DEBE responder 429 a las que excedan.

## API: restablecimiento

## R14
CUANDO llega un restablecimiento con un token vigente y una contraseña válida, la API DEBE dejar la nueva como única contraseña que inicia sesión en la cuenta.

## R15
SI el token no existe, ya se usó o tiene más de 1 hora ENTONCES la API DEBE responder 400 `INVALID_TOKEN` sin cambiar nada.

## R16
SI la contraseña nueva no tiene entre 8 y 128 caracteres ENTONCES la API DEBE responder 400 sin cambiar la contraseña ni gastar el token.

## R17
CUANDO se completa un restablecimiento, la API DEBE cerrar todas las sesiones de la cuenta, de la web y de la app, sin abrir una nueva ni tocar las de otros usuarios.

## R18
CUANDO se completa un restablecimiento, la API DEBE anular los demás enlaces pendientes de la cuenta.

## R19
CUANDO el admin desactiva una cuenta, la API DEBE anular sus enlaces pendientes, también si después la reactiva.

## R20
El sistema DEBE guardar solo el hash SHA-256 del identificador del token.

## R21
El sistema NO DEBE escribir en los logs el token de una petición, de su correo ni de su restablecimiento.

## R22
SI en producción llegan más de 10 restablecimientos desde la misma IP con menos de 60 s entre ellos ENTONCES la API DEBE responder 429 a los que excedan.

## R23
CUANDO se completa un restablecimiento, la API DEBE conservar los tokens de API de la cuenta.

## R24
SI la petición o el restablecimiento llevan un token de API (`ikv_…`) ENTONCES la API DEBE responder 403.

## Web y app

## R25
MIENTRAS `passwordReset` es `true`, el login DEBE mostrar el enlace «He olvidado mi contraseña», en la web y en la app con servidor.

## R26
MIENTRAS `passwordReset` no es `true` (sin SMTP, cargando o error), el login NO DEBE mostrar ese enlace.

## R27
CUANDO el usuario envía su correo en `/forgot-password` y la API responde 200, la página DEBE mostrar un mismo aviso que no diga si la cuenta existe.

## R28
SI la petición falla (404, 429, otro error o la red) ENTONCES `/forgot-password` DEBE mostrar un error traducido en lugar del aviso.

## R29
CUANDO se abre `/reset-password#token=…`, la página DEBE quitar el token de la URL y del historial sin enviarlo hasta que el usuario guarde la contraseña.

## R30
CUANDO el restablecimiento se completa, la página DEBE llevar al login con un aviso de que la contraseña ha cambiado.

## R31
SI falta el token o la API responde `INVALID_TOKEN` o `USER_NOT_FOUND` ENTONCES `/reset-password` DEBE decir que el enlace no es válido o ha caducado y enlazar a `/forgot-password`.

## R32
SI la contraseña nueva no tiene entre 8 y 128 caracteres o la repetición no coincide ENTONCES `/reset-password` DEBE mostrar el error en su campo sin enviar nada.

## R33
SI el restablecimiento falla por otro motivo, incluidos 429 y la red, ENTONCES `/reset-password` DEBE mostrar un error traducido y conservar el formulario.

## R34
MIENTRAS la app está en modo local, `/login`, `/forgot-password` y `/reset-password` DEBEN llevar a Inicio sin pedir nada al servidor.

## R35
El sistema DEBE tener todos los textos nuevos, los de la web y los del correo, en es y en.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Con SMTP, el login lo ofrece y el usuario recibe un enlace de un solo uso y con caducidad | R2, R4, R7, R11, R12, R14, R15, R16, R18, R20, R21, R25, R27, R28, R29, R30, R31, R32, R33 |
| La respuesta es la misma exista o no el correo, y la ruta tiene rate limit | R5, R6, R10, R13, R22, R27 |
| Sin SMTP el enlace no aparece y la ruta no está disponible | R1, R2, R3, R26, R34 |
| Un usuario desactivado no puede restablecer la contraseña | R8, R19 |
| Al restablecerla se cierran las sesiones abiertas | R17 |
| Todos los textos existen en es y en | R12, R35 |
| `pnpm harness --full` pasa en verde | Última task de `tasks.md` |

No salen literalmente del acceptance: R9, R10 y R23 (decisiones 1, 2 y 3 de `design.md`), y R24, que fija lo que ya hace el puente.
