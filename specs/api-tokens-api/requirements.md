# Requirements — api-tokens-api

> Feature 116 (fase 10). Tokens personales de larga duración para scripts e integraciones (p. ej. Home Assistant). Sin UI (es #117).
> «Token» = `ikv_` + selector y verificador en hex (80 caracteres, patrón de `lib/tokens.ts`). «Petición con token» = petición con la cabecera `Authorization: Bearer ikv_…`. «Rutas de gestión» = `POST`/`GET /api/me/api-tokens` y `DELETE /api/me/api-tokens/:id`. «Rutas de cuenta» = todo `/api/auth/*` (puente de Better Auth).

## Datos

## R1
El sistema DEBE guardar cada token en la tabla `api_tokens` (`id`, `user_id` → `user.id` con borrado en cascada, `name`, `selector` único, `verifier_hash`, `expires_at` nullable, `last_used_at` nullable, `created_at`), creada por una migración generada con drizzle-kit.

## R2
El sistema NO DEBE guardar el token ni el verificador en claro: solo el selector y el SHA-256 en hex del verificador.

## Gestión (solo con sesión)

## R3
El sistema DEBE validar el cuerpo de `POST /api/me/api-tokens` con `createApiTokenSchema` de `@ikrive/shared`: `name` texto recortado de 1 a 100 caracteres y `expiresInDays` entero opcional de 1 a 365.

## R4
SI el cuerpo no cumple `createApiTokenSchema` ENTONCES el sistema DEBE responder 400 `application/problem+json` sin crear ningún token.

## R5
CUANDO el usuario crea un token válido, el sistema DEBE guardarlo con `expires_at = ahora + expiresInDays × 24 h` (o `null` sin `expiresInDays`) y responder 201 con `id`, `name`, `createdAt`, `lastUsedAt`, `expiresAt` y `token`.

## R6
El sistema NO DEBE devolver el valor del token en ninguna respuesta que no sea la 201 de creación.

## R7
CUANDO el usuario pide `GET /api/me/api-tokens`, el sistema DEBE devolver solo sus tokens, del más reciente al más antiguo, con `id`, `name`, `createdAt`, `lastUsedAt` y `expiresAt`.

## R8
CUANDO el usuario pide `DELETE /api/me/api-tokens/:id` sobre un token suyo, el sistema DEBE borrarlo y responder 204.

## R9
SI `:id` no existe o es de otro usuario ENTONCES el sistema DEBE responder 404 `application/problem+json` al `DELETE` sin borrar nada.

## R10
SI una petición a una ruta de gestión no tiene sesión ni token ENTONCES el sistema DEBE responder 401.

## Autenticación con token

## R11
CUANDO llega una petición con token válido a una ruta protegida por `app.authenticate`, el sistema DEBE atenderla como el usuario dueño del token.

## R12
MIENTRAS se atiende una petición con token, el sistema DEBE responder 404 a los recursos de otro usuario, igual que con sesión.

## R13
SI el token de una petición con token está mal formado, no existe (revocado), ha caducado (`now >= expires_at`) o es de un usuario desactivado ENTONCES el sistema DEBE responder 401 `application/problem+json` con el mismo cuerpo en todos los casos.

## R14
El sistema DEBE comparar el verificador en tiempo constante (`verifierMatches`).

## R15
CUANDO una petición con token se autentica, el sistema DEBE guardar la fecha actual en `last_used_at` de ese token.

## R16
CUANDO llega una petición con `Authorization: Bearer` cuyo valor no empieza por `ikv_`, el sistema DEBE autenticarla como sesión de Better Auth, como hasta ahora.

## Rutas prohibidas para tokens

## R17
SI una petición con token válido llega a una ruta de administración (`app.requireAdmin`) ENTONCES el sistema DEBE responder 403 `application/problem+json`, también si el dueño es admin.

## R18
SI una petición con token válido llega a una ruta de gestión ENTONCES el sistema DEBE responder 403 `application/problem+json` sin crear, listar ni borrar tokens.

## R19
SI una petición con token llega a una ruta de cuenta ENTONCES el sistema DEBE responder 403 `application/problem+json` sin llamar a Better Auth.

## Rate limit

## R20
El sistema DEBE contar las peticiones con token en el rate limit global de las rutas `/api` (300/min) y responder 429 al superarlo.

## Tabla de acceptance

| Acceptance | Requirements |
|---|---|
| Endpoints para crear, listar y revocar tokens propios; el valor solo se devuelve al crearlo y en la base se guarda su hash | R1, R2, R3, R4, R5, R6, R7, R8, R9, R10 |
| Una petición con un token válido accede a los datos de su usuario y a nada de otro usuario (404) | R11, R12, R16 |
| Un token revocado, caducado o de un usuario desactivado responde 401 | R13, R14 |
| Con un token no se puede usar ninguna ruta de admin ni crear o revocar tokens, ni cambiar la contraseña o la cuenta (403) | R17, R18, R19 |
| Las peticiones con token cuentan para el rate limit de la API | R20 |
| Se guarda la fecha de último uso de cada token | R15 |
| `pnpm harness --full` pasa en verde | R1–R20 (T12) |
