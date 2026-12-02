# Requirements — oidc-link-app-api

Segunda parte de `oidc-login-api` (#91), cuyos requirements siguen vigentes salvo su R38, que R9 sustituye para `client=app`. Se apoya en `oidc-account-unique` (#108), ya en `main`. «Flujo `link`» y «flujo `app`»: los que empiezan en `POST /api/auth/oidc/link` y en `GET /api/auth/oidc/login?client=app`. Contrato y códigos en `design.md`.

## Vinculación explícita

## R1
CUANDO un usuario con sesión de cookie pide `POST /api/auth/oidc/link` desde un origen confiable y OIDC está disponible, el sistema DEBE responder 200 `{ url }` con la petición de autorización de #91 R12, ligada a su usuario y a su navegador.

## R2
CUANDO el flujo `link` vuelve con una identidad de su mismo email verificado por el proveedor, el sistema DEBE vincularla a su cuenta, conservar su contraseña y su sesión y terminar en `${BASE_URL}/settings?oidc=linked`, también con `DISABLE_SIGNUP`, con cuenta local no verificada y si ya estaba vinculada a él.

## R3
CUANDO un usuario vinculado de forma explícita entra por OIDC, el sistema DEBE crear la sesión de esa misma cuenta, que sigue admitiendo su contraseña.

## R4
SI en el flujo `link` el email difiere, el proveedor no lo declara verificado o la identidad es de otro usuario ENTONCES el sistema DEBE terminar en `${BASE_URL}/settings?oidc_error=<código>` con `email_mismatch`, `email_not_verified` o `already_linked`, sin vincular nada.

## R5
SI `POST /api/auth/oidc/link` llega sin sesión, con `Authorization`, desde un origen no confiable o con OIDC no disponible ENTONCES el sistema DEBE responder 401, 400, 403 o 503 respectivamente, sin iniciar el flujo.

## R6
SI el usuario se desactiva durante el flujo `link` ENTONCES el sistema DEBE terminar con `account_disabled` sin vincular nada ni crear sesión.

## R7
El sistema NO DEBE guardar en la base de datos tokens del proveedor al vincular ni en el flujo `app`.

## App móvil

## R8
CUANDO el flujo `app` se inicia con un `code_challenge` de 43 caracteres base64url y se completa, el sistema DEBE terminar en `${BASE_URL}/app-login#code=<código>`, con un código de un solo uso en el fragmento y sin el token de sesión en ninguna URL.

## R9
SI `GET /api/auth/oidc/login` recibe un `client` distinto de `web` y `app`, o `app` sin un `code_challenge` válido, ENTONCES el sistema DEBE responder 400 sin iniciar el flujo.

## R10
CUANDO termina un flujo `app`, el sistema DEBE borrar la sesión que creó en el navegador y su cookie.

## R11
CUANDO la app envía a `POST /api/auth/oidc/exchange` el código y el `codeVerifier` cuyo SHA-256 es el challenge, en menos de 2 minutos, el sistema DEBE crear una sesión propia y devolver su token en `set-auth-token`, legible por CORS y válido como Bearer en las rutas con sesión.

## R12
SI el código no existe, caducó, ya se usó, su usuario ya no existe o el `codeVerifier` (43–128 caracteres) no corresponde ENTONCES el sistema DEBE responder 400 `INVALID_CODE` sin crear sesión y dejando el código inservible.

## R13
El sistema DEBE guardar solo el SHA-256 del código de canje.

## R14
SI el usuario se desactiva entre el fin del flujo y el canje ENTONCES el sistema DEBE responder 403 sin crear sesión.

## Comunes

## R15
SI se abre `/api/auth/oidc/complete` sin la cookie firmada del flujo, sin sesión, en `link` y `app` sin la prueba de que el callback de ese flujo terminó bien o, en `app`, con una sesión anterior a su inicio, ENTONCES el sistema DEBE terminar con `flow_expired` sin emitir ningún código ni decir que se ha vinculado.

## R16
SI un flujo `link` o `app` falla ENTONCES el sistema DEBE redirigir a `${BASE_URL}/settings?oidc_error=<código>` o a `${BASE_URL}/app-login#error=<código>` con uno de los códigos de `OIDC_ERROR_CODES`, sin `error_description`.

## R17
CUANDO una IP (`request.ip`) supera 20 peticiones por minuto a `/api/auth/oidc/link` o a `/api/auth/oidc/exchange`, el sistema DEBE responder 429 `application/problem+json` con `retry-after` en ese endpoint y solo a esa IP, aunque no haya cabeceras de proxy, con un único contador para todos los métodos y todas las grafías de la ruta que llegan al endpoint.

## R18
MIENTRAS OIDC no está configurado, el sistema DEBE responder 404 a `/api/auth/oidc/link` y `/api/auth/oidc/exchange`.

## R19
El sistema DEBE dejar `pnpm harness --full` en verde.

## Endurecimiento

## R20
SI el callback de un flujo `link` llega sin sesión o con la sesión de un usuario distinto del que lo inició ENTONCES el sistema DEBE terminar con `flow_expired` sin vincular nada.

## R21
SI `POST /api/auth/oidc/exchange` llega con un `Origin` no confiable, también sin cookies, ENTONCES el sistema DEBE responder 403 sin crear sesión ni gastar el código.

## R22
El sistema NO DEBE escribir en el log ni en la consola, con ningún nivel, el código de canje, el `codeVerifier`, el `code_challenge`, la prueba de R15 ni el token de sesión, tampoco con un cuerpo mal formado, un error o una grafía alternativa de la ruta.

## Concurrencia (con el índice y la cola de #108)

## R23 (retirado)
Pasa a `oidc-account-unique` (#108), R1.

## R24 (retirado)
Pasa a `oidc-account-unique` (#108), R2.

## R25 (retirado)
Pasa a `oidc-account-unique` (#108), R3.

## R26 (retirado)
Pasa a `oidc-account-unique` (#108), R4.

## R27 (retirado)
Pasa a `oidc-account-unique` (#108), R5.

## R28
CUANDO dos flujos `link` de una identidad terminan a la vez, el sistema DEBE dejar una sola fila en `account` y terminar el segundo con `linked` si es el mismo usuario o `already_linked` si es otro.

## R29 (retirado)
Pasa a `oidc-account-unique` (#108), R6.

## R30
SI el INSERT en `account` de un flujo `link` o `app` choca con el índice único ENTONCES el sistema DEBE terminar con `provider_error` en el destino de su flujo, sin 500, sesión, vínculo ni usuario nuevo sin cuenta.

## R31 (retirado)
Pasa a `oidc-account-unique` (#108), R9.

## Cobertura del acceptance

| acceptance | Requirements |
|---|---|
| Vincula una identidad de su mismo email verificado, conserva su contraseña y después entra por OIDC | R1–R3, R7, R15–R18, R20, R22 |
| Rechazo con código estable si el email difiere, no está verificado o es de otro usuario | R4, R5, R16 |
| La app canjea un código de un solo uso ligado a su `code_challenge`, sin token en una URL | R8–R11, R13, R15–R18, R21, R22 |
| Código desconocido, caducado, usado o con otro verifier no crea sesión | R12, R13 |
| Un usuario desactivado ni vincula ni canjea | R6, R14 |
| Dos vinculaciones simultáneas, una fila; choque en vincular o en la app, `provider_error` en su destino | R28, R30 |
| `pnpm harness --full` en verde | R19 |
