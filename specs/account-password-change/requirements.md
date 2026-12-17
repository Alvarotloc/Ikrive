# Requirements — account-password-change

> Feature 135 (fase 11). Cambiar la contraseña desde Ajustes, en la web y en la app con «Mi servidor».
> «Ruta» = `POST /api/auth/change-password`. «Tarjeta» = la tarjeta «Contraseña» de Ajustes. «Cambio» = una petición a la ruta con `revokeOtherSessions: true`, que es lo que envía la tarjeta.

## API

## R1
CUANDO llega un cambio con la contraseña actual correcta y una nueva válida, la API DEBE dejar la nueva como única contraseña que inicia sesión en la cuenta.

## R2
SI la contraseña actual es incorrecta ENTONCES la ruta DEBE responder 400 `INVALID_PASSWORD` sin cambiar la contraseña ni las sesiones.

## R3
SI la contraseña nueva tiene menos de 8 caracteres ENTONCES la ruta DEBE responder 400 `PASSWORD_TOO_SHORT` sin cambiar la contraseña ni las sesiones.

## R4
SI la contraseña nueva tiene más de 128 caracteres ENTONCES la ruta DEBE responder 400 `PASSWORD_TOO_LONG` sin cambiar la contraseña ni las sesiones.

## R5
CUANDO se completa un cambio, la API DEBE invalidar todas las sesiones anteriores del usuario, sin tocar las de otros usuarios.

## R6
CUANDO se completa un cambio autenticado con la cookie, la respuesta DEBE traer en `set-cookie` una sesión nueva válida.

## R7
CUANDO se completa un cambio autenticado con el token de la app, la respuesta DEBE traer en `set-auth-token`, legible por CORS, el token de una sesión nueva válida.

## R8
SI en producción llegan más de 3 peticiones a la ruta desde la misma IP con menos de 10 s entre ellas ENTONCES la API DEBE responder 429 a las que excedan.

## R9
SI la petición a la ruta lleva un token de API (`ikv_…`) ENTONCES la API DEBE responder 403 sin cambiar la contraseña.

## R10
SI la cuenta no tiene contraseña (solo entra con OIDC) ENTONCES la ruta DEBE responder 400 `CREDENTIAL_ACCOUNT_NOT_FOUND` sin cambiar las cuentas ni las sesiones.

## R11
CUANDO se completa un cambio, la API DEBE conservar los tokens de API del usuario.

## Web y app

## R12
MIENTRAS la cuenta tiene contraseña y la SPA usa un servidor (en la web o en la app), Ajustes DEBE mostrar la tarjeta.

## R13
MIENTRAS la cuenta no tiene contraseña, o no se sabe si la tiene (cargando o error), Ajustes NO DEBE mostrar la tarjeta.

## R14
MIENTRAS la app está en modo local, Ajustes NO DEBE mostrar la tarjeta ni pedir las cuentas al servidor.

## R15
CUANDO el usuario envía el formulario válido, la tarjeta DEBE enviar a la ruta la contraseña actual, la nueva y `revokeOtherSessions: true`.

## R16
CUANDO el cambio se completa, la tarjeta DEBE vaciar el formulario y mostrar un toast de confirmación.

## R17
CUANDO el cambio se completa en la app, el sistema DEBE guardar el token nuevo y usarlo en las peticiones siguientes.

## R18
SI la contraseña nueva no tiene entre 8 y 128 caracteres ENTONCES la tarjeta DEBE mostrar el error en ese campo sin enviar la petición.

## R19
SI la repetición no coincide con la contraseña nueva ENTONCES la tarjeta DEBE mostrar el error en ese campo sin enviar la petición.

## R20
SI la ruta responde `INVALID_PASSWORD` ENTONCES la tarjeta DEBE mostrar «La contraseña actual no es correcta» en el campo de la actual.

## R21
SI la ruta responde 429 ENTONCES la tarjeta DEBE mostrar un error que pida esperar unos segundos.

## R22
SI el cambio falla por cualquier otro motivo, incluida la red, ENTONCES la tarjeta DEBE mostrar un error traducido, nunca el mensaje en inglés del servidor.

## R23
El sistema DEBE validar la contraseña nueva, en el registro y en la tarjeta, con los mismos límites que configura la API, definidos una sola vez en `packages/shared`.

## R24
El sistema DEBE tener todos los textos de la tarjeta en `es.json` y en `en.json`.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Cambia la contraseña con la actual y la nueva; después solo entra con la nueva | R1, R12, R15, R16, R19 |
| Con la actual incorrecta o una nueva de menos de 8 no cambia nada y se muestra el error | R2, R3, R4, R18, R20, R22, R23 |
| Se cierran las demás sesiones y la actual sigue abierta, con cookie y con token | R5, R6, R7, R17 |
| La ruta tiene rate limit y un token de API no puede usarla | R8, R9, R21 |
| Una cuenta solo OIDC y el modo local no muestran la opción | R10, R13, R14 |
| Todos los textos existen en es y en | R24 |
| `pnpm harness --full` pasa en verde | Última task de `tasks.md` |

R11 no sale del acceptance: fija el comportamiento actual (decisión 1 de `design.md`). R19 depende de la decisión 2.
