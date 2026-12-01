# Requirements — verify-password-disabled

«La ruta»: `/api/auth/verify-password`. «Grafía»: forma de escribir el destino de la petición (barras, mayúsculas, `%`, `..`, `\`, query, forma absoluta). «Cerrada»: 404 sin ejecutar el endpoint.

## R1
CUANDO llega un POST a la ruta con un cuerpo JSON válido, con o sin sesión (cookie o Bearer), con la contraseña correcta o una incorrecta y con OIDC o sin él, el sistema DEBE responder 404 con el cuerpo `Not Found` (`text/plain`).

## R2
CUANDO llega una petición a la ruta, el sistema NO DEBE verificar la contraseña ni modificar filas de `user`, `account` o `session`.

## R3
SI un POST con sesión y la contraseña correcta usa otra grafía de la ruta ENTONCES el sistema DEBE responder 404 sin verificar la contraseña, con OIDC y sin él.

## R4
DONDE OIDC está configurado, el sistema DEBE tener cerradas exactamente `/sign-in/social`, `/link-social`, `/unlink-account`, `/get-access-token`, `/refresh-token`, `/account-info` y `/verify-password` entre las rutas de Better Auth.

## R5
MIENTRAS OIDC no está configurado, el sistema DEBE tener cerrada únicamente `/verify-password` entre las rutas de Better Auth.

## R6
El sistema DEBE conservar, con OIDC y sin él, el inicio de sesión y el cambio de contraseña: la contraseña correcta se acepta y la incorrecta se rechaza con su código actual.

## R7
El sistema DEBE pasar `pnpm harness --full`.

## Cobertura del acceptance

| acceptance | R |
|---|---|
| 404 con y sin sesión, contraseña correcta e incorrecta, con y sin OIDC, sin verificarla | R1, R2, R3 |
| Con OIDC siguen cerradas las mismas rutas; sin OIDC, ninguna otra | R4, R5 |
| Inicio de sesión y cambio de contraseña con y sin OIDC | R6 |
| Los 4 tests de `wrong-password.test.ts` se sustituyen y los demás no cambian | R1, R2, R6 (T3) |
| `pnpm harness --full` en verde | R7 |
