# Implementación — api-tokens-api (#116)

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `packages/shared/src/schemas/api-tokens.ts` (nuevo) | `createApiTokenSchema` (`name` recortado 1–100, `expiresInDays` entero 1–365 opcional), `apiTokenSchema`, `apiTokenSecretSchema` y tipos `CreateApiToken`, `ApiToken`, `ApiTokenSecret`. |
| `packages/shared/src/index.ts` | Re-exporta `schemas/api-tokens`. |
| `packages/shared/src/schemas/api-tokens.test.ts` (nuevo) | 4 tests de límites. |
| `packages/db/src/schema/api-tokens.ts` (nuevo) + `index.ts` | Tabla `api_tokens` según el design (selector único, índice por `user_id`, cascada con `user`). |
| `packages/db/migrations/0017_api_tokens.sql` + `meta/` | Generada con `pnpm --filter @ikrive/db db:generate --name api_tokens`. |
| `apps/api/src/lib/tokens.ts` | `API_TOKEN_PREFIX = 'ikv_'` y `apiTokenFromHeader(authorization)` (esquema `Bearer` sin distinguir mayúsculas; prefijo sí). |
| `apps/api/src/modules/api-tokens/repository.ts` (nuevo) | `listByUser` (createdAt desc, rowid desc), `create`, `delete(userId, id)` → nº de filas, `findBySelector` (join a `user` + `activeUserFilter`, devuelve los campos de `SessionUser`), `touch`. |
| `apps/api/src/modules/api-tokens/service.ts` (nuevo) | `create`, `list`, `remove` (`NotFoundError`), `authenticate(raw, now)` con `parseFeedToken` + `verifierMatches` + caducidad + `touch`. |
| `apps/api/src/modules/api-tokens/routes.ts` (nuevo) | `POST`/`GET /me/api-tokens`, `DELETE /me/api-tokens/:id`; `preValidation: app.requireSession`. |
| `apps/api/src/plugins/auth.ts` | Opción `apiTokens`, `request.apiTokenId`, rama de token en `authenticate` antes de `getSession` (401 `Invalid API token`), decorador `requireSession` (403 con token), `requireAdmin` sobre `requireSession`, 403 en el puente `/api/auth/*` ante cualquier `Bearer ikv_…` (sin verificarlo). |
| `apps/api/src/app.ts` | Crea el servicio antes de `authPlugin`, lo pasa como `apiTokens` y registra `apiTokensRoutes` bajo `/api`. |
| `apps/api/test/api-tokens.test.ts` (nuevo) | 18 tests de integración. |

## Trazabilidad

| R | Tests |
|---|---|
| R1 | `apps/api/test/api-tokens.test.ts` › `stores only the selector and the verifier hash`, `deletes the tokens with the user` (cascada); la migración se aplica en todos los tests |
| R2 | `api-tokens.test.ts` › `stores only the selector and the verifier hash` |
| R3 | `packages/shared/src/schemas/api-tokens.test.ts` › los 4 tests; `api-tokens.test.ts` › `creates a token` (nombre recortado) |
| R4 | `api-tokens.test.ts` › `rejects invalid tokens`; `api-tokens.test.ts (shared)` › `rejects an empty or 101-character name`, `rejects 0, 366 and 1.5 days` |
| R5 | `api-tokens.test.ts` › `creates a token` |
| R6 | `api-tokens.test.ts` › `lists only own tokens without the value` |
| R7 | `api-tokens.test.ts` › `lists only own tokens without the value` |
| R8 | `api-tokens.test.ts` › `revokes a token` |
| R9 | `api-tokens.test.ts` › `returns 404 for unknown or foreign tokens` |
| R10 | `api-tokens.test.ts` › `requires authentication` |
| R11 | `api-tokens.test.ts` › `acts as its user` |
| R12 | `api-tokens.test.ts` › `hides other users' data` |
| R13 | `api-tokens.test.ts` › `rejects invalid tokens with the same 401`, `revokes a token` |
| R14 | `api-tokens.test.ts` › `compares the verifier in constant time` |
| R15 | `api-tokens.test.ts` › `records the last use` |
| R16 | `api-tokens.test.ts` › `keeps native session bearer tokens working` |
| R17 | `api-tokens.test.ts` › `forbids admin routes even for an admin` |
| R18 | `api-tokens.test.ts` › `forbids managing tokens with a token` |
| R19 | `api-tokens.test.ts` › `forbids account routes` |
| R20 | `api-tokens.test.ts` › `counts token requests in the API rate limit` |

## `pnpm harness --full`

```
[OK]    129 features: 115 done, 13 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #116 api-tokens-api (in_progress)
[OK]    Rama actual: feat/api-tokens-api
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test        (shared 372, db 3, api 912 [59 ficheros], web 1062, mobile 45)
[OK]    Arnés en verde.
```

## Desviaciones del spec

1. **Firma de `service.authenticate`:** el design dice `SessionUser | null`; devuelve `{ user: SessionUser; tokenId: string } | null` porque `plugins/auth.ts` necesita el id para `request.apiTokenId` (que el design también pide). Mismo comportamiento.
2. **Nombre de la migración:** `0017_api_tokens.sql` (con `--name api_tokens`) en vez del nombre aleatorio de drizzle-kit, siguiendo los nombres descriptivos de 0000–0016. SQL sin tocar.
3. **Test de rate limit:** las 301 peticiones con token van desde `remoteAddress: '10.0.0.2'`, para que las del setup (registro, creación del token) no consuman ese cubo. Siguen siendo secuenciales, 301 peticiones, como `rate-limit.test.ts`.
4. **`apiTokenFromHeader`** acepta espacios alrededor del valor y trata como token personal todo valor `Bearer` que empiece por `ikv_` (aunque tenga más texto), de modo que no llegue nunca a Better Auth; un valor así da 401 (rutas de datos) o 403 (puente).

Sin UI: no aplican capturas.
