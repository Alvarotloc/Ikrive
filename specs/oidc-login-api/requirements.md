# Requirements — oidc-login-api

«OIDC configurado»: las tres variables obligatorias tienen valor. «OIDC disponible»: además, el documento de discovery se ha leído y validado. «Local verificada»: `user.emailVerified` es `true`. Los códigos de error y el contrato están en `design.md`. La vinculación explícita y la app son de `oidc-link-app-api` (#100); los requirements `(retirado)` indican a qué `R` de ese spec pasan.

## Configuración

## R1
MIENTRAS ninguna variable `OIDC_*` tiene valor, el sistema DEBE mantener el alta, el login, la sesión por cookie y por token y los endpoints de cuenta como hasta ahora, sin ninguna petición de discovery y con las rutas `/api/auth/oidc/*` en 404.

## R2
SI alguna variable `OIDC_*` tiene valor y falta alguna de `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID` u `OIDC_CLIENT_SECRET` ENTONCES el sistema DEBE abortar `loadConfig` (servidor y jobs) con `Invalid configuration` nombrando cada variable que falta y sin mostrar el valor de ninguna.

## R3
El sistema DEBE tratar una variable `OIDC_*` vacía o con solo espacios como no definida.

## R4
SI `OIDC_ISSUER_URL` no es una URL `http(s)` sin credenciales, query ni fragmento ENTONCES el sistema DEBE abortar `loadConfig` con `Invalid configuration` y el nombre de la variable.

## R5
El sistema DEBE documentar cada variable `OIDC_*` en la tabla de `docs/self-hosting.md`.

## Discovery y endpoint público

## R6
DONDE OIDC está configurado, el sistema DEBE completar el arranque y atender el login por contraseña y las rutas con sesión aunque el discovery falle o no responda nunca.

## R7
El sistema DEBE abortar a los 5 s cada petición de discovery y de JWKS, y a los 10 s cada petición al token endpoint y a userinfo.

## R8
SI el documento de discovery no es 200 JSON, su `issuer` no coincide con `OIDC_ISSUER_URL` (salvo la barra final) o le falta una URL `http(s)` de autorización, token o JWKS ENTONCES el sistema DEBE considerar OIDC no disponible y escribir un aviso en el log sin secretos.

## R9
CUANDO OIDC no está disponible y llega una petición al endpoint público o al inicio del flujo pasados 30 s desde el último intento, el sistema DEBE reintentar el discovery con un único intento simultáneo.

## R10
El sistema DEBE responder a `GET /api/public/auth-config` sin sesión, sin esperar al discovery y con `cache-control: no-store`: `{ oidc: { name } }` si OIDC está disponible y `{ oidc: null }` en otro caso, sin ningún otro dato.

## R11
CUANDO un origen de `TRUSTED_ORIGINS` consulta `GET /api/public/auth-config`, el sistema DEBE incluir las cabeceras CORS de la app.

## Flujo web

## R12
CUANDO el navegador abre `GET /api/auth/oidc/login`, el sistema DEBE redirigir (302) al authorization endpoint con `response_type=code`, el `redirect_uri` `${BASE_URL}/api/auth/callback/oidc`, los scopes `openid profile email`, `state`, `nonce` y PKCE S256.

## R13
SI OIDC no está disponible al abrir `GET /api/auth/oidc/login` ENTONCES el sistema DEBE redirigir a `${BASE_URL}/login?oidc_error=provider_unavailable`.

## R14
CUANDO el proveedor devuelve un `code` válido en el flujo web, el sistema DEBE crear una sesión con cookie y terminar en `${BASE_URL}/`.

## R15
El sistema DEBE identificar la cuenta del proveedor por la pareja `iss` y `sub` del id_token, aunque cambie su email.

## R16
CUANDO una identidad nueva puede darse de alta, el sistema DEBE crear el usuario con `email_verified` del proveedor, `user_settings` y un nombre no vacío (`name`, `preferred_username` o la parte local del email).

## R17
CUANDO la instancia no tiene usuarios, el sistema DEBE dar el rol `admin` al usuario creado por OIDC, también con `DISABLE_SIGNUP`.

## R18
El sistema NO DEBE modificar el email, el nombre ni el rol de un usuario existente con los datos del proveedor.

## R19
CUANDO una IP (`request.ip`) supera 20 peticiones por minuto a `/api/auth/oidc/login`, `/api/auth/oidc/complete` o `/api/auth/callback/oidc`, el sistema DEBE responder 429 `application/problem+json` con `retry-after` en ese endpoint y solo a esa IP, aunque no haya cabeceras de proxy y la ruta lleve segmentos `..`.

## R46
DONDE OIDC está configurado, el sistema DEBE conservar en las rutas de `/api/auth/*` que no son OIDC el límite de peticiones de Better Auth y el formato de su 429.

## Verificación de identidad

## R20
SI la respuesta de token no lleva `id_token`, o este no supera firma (algoritmo asimétrico permitido), `iss`, `aud`, `azp` con varias audiencias, `exp`, `sub` o `nonce` ENTONCES el sistema DEBE terminar con `provider_error` sin crear usuario, cuenta ni sesión.

## R21
CUANDO el id_token no trae `email`, el sistema DEBE tomar el perfil de userinfo solo si su `sub` es igual al del id_token.

## R22
El sistema DEBE considerar verificado el email solo si `email_verified` es el booleano `true` en la misma fuente de la que sale el email.

## R23
SI el proveedor no da un email con formato válido ENTONCES el sistema DEBE terminar con `email_missing` sin crear nada.

## R24
DONDE OIDC está configurado, el sistema DEBE responder 404 en `/api/auth/` a `sign-in/social` (incluido el login con `idToken` en el cuerpo), `link-social`, `unlink-account`, `get-access-token`, `refresh-token` y `account-info`.

## Altas, vinculación y cuentas desactivadas

## R25
SI `DISABLE_SIGNUP` está activo, hay usuarios y la identidad no corresponde a ninguna cuenta ENTONCES el sistema DEBE terminar con `signup_disabled` sin crear usuario, cuenta ni sesión.

## R26
CUANDO una identidad sin vincular tiene el email de un usuario, el sistema DEBE vincularla en el login solo si el proveedor declara el email verificado y la cuenta es local verificada.

## R27
SI una identidad sin vincular tiene el email de un usuario y no se cumple R26 ENTONCES el sistema DEBE terminar con `account_not_linked` sin crear cuenta ni sesión ni cambiar la contraseña ni la verificación del usuario.

## R28 (retirado)
Pasa a `oidc-link-app-api` (#100), R1–R3.

## R29 (retirado)
Pasa a `oidc-link-app-api` (#100), R4.

## R30 (retirado)
Pasa a `oidc-link-app-api` (#100), R5.

## R31
SI la identidad corresponde, por vínculo previo o por email, a un usuario desactivado ENTONCES el sistema DEBE terminar sin crear sesión ni vincular nada, con `account_disabled` (vínculo previo o R26) o `account_not_linked` (R27).

## R32
El sistema NO DEBE guardar en la base de datos el access token, el refresh token ni el id_token del proveedor.

## Errores en el navegador

## R33
SI el flujo falla después de salir hacia el proveedor ENTONCES el sistema DEBE redirigir a `${BASE_URL}/login?oidc_error=<código>` con uno de los códigos de `OIDC_ERROR_CODES` y sin `error_description`, aunque el error sea desconocido o venga del proveedor.

## R34
SI el `state` falta, está caducado, ya se usó o no coincide con la cookie del navegador ENTONCES el sistema DEBE terminar con `flow_expired` sin crear sesión.

## R35
SI Better Auth responde al callback con un error que no es una redirección ENTONCES el sistema DEBE redirigir como `provider_error` (o como `flow_expired`, R44, si no existe la cookie de flujo) en lugar de mostrar el JSON.

## R36
El sistema NO DEBE escribir en el log la query de `/api/auth/callback/*` ni de `/api/auth/oidc/*`, tampoco con la ruta codificada, en mayúsculas o con barras repetidas.

## App móvil y fin del flujo

## R37 (retirado)
Pasa a `oidc-link-app-api` (#100), R8.

## R38
SI `GET /api/auth/oidc/login` recibe un `client` distinto de `web` (también `app`, hasta #100) ENTONCES el sistema DEBE responder 400 sin iniciar el flujo.

## R39 (retirado)
Pasa a `oidc-link-app-api` (#100), R10.

## R40 (retirado)
Pasa a `oidc-link-app-api` (#100), R11.

## R41 (retirado)
Pasa a `oidc-link-app-api` (#100), R12.

## R42 (retirado)
Pasa a `oidc-link-app-api` (#100), R13.

## R43 (retirado)
Pasa a `oidc-link-app-api` (#100), R14.

## R44
SI se abre `/api/auth/oidc/complete` sin la cookie firmada del flujo, sin sesión o con una sesión anterior a su inicio, ENTONCES el sistema DEBE terminar con `flow_expired` en `${BASE_URL}/login`, sin el destino de éxito.

## R45
El sistema DEBE dejar `pnpm harness --full` en verde.

## Cobertura del acceptance

| acceptance | Requirements |
|---|---|
| Sin variables no cambia; incompleta falla con mensaje claro | R1–R5, R46 |
| Test contra un proveedor simulado completa el flujo y crea sesión | R6–R9, R12–R24, R32–R36, R38, R44 |
| Con `DISABLE_SIGNUP`, usuario sin cuenta previa rechazado | R17, R25 |
| Solo se vincula por email si el proveedor lo declara verificado | R22, R26, R27, R31; explícita: #100 |
| Endpoint público con disponibilidad y nombre, sin secretos | R10, R11 (y R6–R9) |
| `pnpm harness --full` en verde | R45 |
