# Design — api-tokens-api

Módulo propio `api-tokens` que reutiliza el esquema selector/verificador de `lib/tokens.ts` (feed iCal, enlaces de informe) y se engancha en los decoradores de `plugins/auth.ts`. Sin dependencias nuevas. Sin UI (es #117).

## Decisión principal: implementación propia, no `@better-auth/api-key`

better-auth 1.7.7 (fijada) no trae el plugin apiKey; habría que añadir `@better-auth/api-key`. Se descarta:

- **Desactivados:** su modo `enableSessionForAPIKeys` fabrica una sesión en `getSession` que no mira `user.disabled_at` (el bloqueo actual vive en el hook `session.create.before` y en el borrado de sesiones al desactivar). Habría que parchearlo igual en `authenticate`.
- **Rutas prohibidas:** con esa sesión simulada, `requireAdmin` y el puente `/api/auth/*` (cambio de contraseña, `update-user`…) no distinguen token de sesión; además el plugin publica sus propios endpoints de gestión bajo `/api/auth/api-key/*`, que también habría que cerrar a los tokens y adaptar a RFC 7807.
- **Coste:** una dependencia más acoplada a la versión de Better Auth, una tabla `apikey` con muchos campos que no usamos (permisos, refill, metadata) y otro esquema de hash distinto del que ya tiene el repo.

La versión propia son ~150 líneas, sigue el patrón probado de `calendar`/`report-shares` (incluido `activeUserFilter`) y deja las rutas de gestión en Fastify con zod, listas para la OpenAPI de #118.

## Cabecera: `Authorization: Bearer ikv_<80 hex>`

El plugin `bearer()` ya usa `Authorization: Bearer <token de sesión>` para la app nativa. Para no chocar, los tokens personales llevan el prefijo `ikv_` (los de sesión de Better Auth nunca lo tienen) y `authenticate` decide por él **antes** de llamar a `getSession`:

```
Authorization: Bearer ikv_…   → verificación de token (nunca llega a Better Auth)
cualquier otra cosa           → getSession (cookie o bearer de sesión), sin cambios (R16)
```

Alternativa descartada: cabecera propia `X-API-Key`. Funciona, pero Bearer es lo que esperan Home Assistant (`rest_command` con `authorization`), curl y el esquema `http/bearer` de OpenAPI (#118); el prefijo ya resuelve el choque. Además el prefijo deja reconocer un token filtrado (secret scanning).

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `packages/shared/src/schemas/api-tokens.ts` (nuevo) + `index.ts` | `createApiTokenSchema`, `apiTokenSchema`, `apiTokenSecretSchema` y tipos. |
| shared | `packages/shared/src/schemas/api-tokens.test.ts` (nuevo) | Límites de `name` y `expiresInDays`. |
| db | `packages/db/src/schema/api-tokens.ts` (nuevo) + `index.ts` | Tabla `api_tokens`. |
| db | `packages/db/migrations/0017_*.sql` | `pnpm --filter @ikrive/db db:generate`. |
| api | `apps/api/src/lib/tokens.ts` | `API_TOKEN_PREFIX = 'ikv_'` y `apiTokenFromHeader(authorization)`: devuelve el valor si es `Bearer ikv_…` (esquema sin distinguir mayúsculas), si no `null`. |
| api | `apps/api/src/modules/api-tokens/repository.ts` | `listByUser`, `create`, `delete(userId, id)`, `findBySelector` (join con `user` + `activeUserFilter`), `touch(id, now)`. |
| api | `apps/api/src/modules/api-tokens/service.ts` | `create`, `list`, `remove`, `authenticate(raw, now)`. |
| api | `apps/api/src/modules/api-tokens/routes.ts` | Rutas de gestión con `preValidation: app.requireSession`. |
| api | `apps/api/src/plugins/auth.ts` | Opción `apiTokens`, `request.apiTokenId`, `authenticate` con token, `requireSession`, 403 en `requireAdmin` y en el puente. |
| api | `apps/api/src/app.ts` | Crear el servicio antes de `authPlugin`, pasárselo y registrar `apiTokensRoutes` bajo `/api`. |
| test | `apps/api/test/api-tokens.test.ts` (nuevo) | Integración. |

## Base de datos

```ts
export const apiTokens = sqliteTable('api_tokens', {
  id: id(),
  userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  selector: text().notNull(),
  verifierHash: text().notNull(),                       // hex SHA-256
  expiresAt: integer({ mode: 'timestamp_ms' }),         // null = no caduca
  lastUsedAt: integer({ mode: 'timestamp_ms' }),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex('api_tokens_selector_idx').on(t.selector), index('api_tokens_user_id_idx').on(t.userId)]);
```

Revocar = borrar la fila (sin `revoked_at`): un token revocado se comporta como uno desconocido (401) y la lista de #117 no necesita estado. Borrar el usuario borra sus tokens por la cascada.

## Esquemas (`packages/shared`)

```ts
export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1).max(100),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export const apiTokenSchema = z.object({
  id: z.string(), name: z.string(),
  createdAt: z.string(), lastUsedAt: z.string().nullable(), expiresAt: z.string().nullable(),
});
export const apiTokenSecretSchema = apiTokenSchema.extend({ token: z.string() }); // solo en el 201
// tipos: CreateApiToken (z.input), ApiToken, ApiTokenSecret
```

## Contrato HTTP

| Método y ruta | Cuerpo | Éxito | Errores |
|---|---|---|---|
| `POST /api/me/api-tokens` | `createApiTokenSchema` | 201 `apiTokenSecretSchema` | 400, 401, 403 (token) |
| `GET /api/me/api-tokens` | — | 200 `apiTokenSchema[]` | 401, 403 (token) |
| `DELETE /api/me/api-tokens/:id` | — | 204 | 401, 403 (token), 404 |

Las rutas de gestión usan `preValidation` (como `admin-users`) para que un token reciba 403 y no 400. Todos los errores son `AppError` → RFC 7807.

## `plugins/auth.ts`

```ts
interface FastifyRequest { user: SessionUser | null; apiTokenId: string | null }   // null = sesión
interface FastifyInstance {
  authenticate(request): Promise<void>;     // sesión o token
  requireSession(request): Promise<void>;   // authenticate + ForbiddenError si apiTokenId
  requireAdmin(request): Promise<void>;     // authenticate + ForbiddenError si apiTokenId o si no es admin
}
export interface AuthPluginOptions { auth; apiTokens: Pick<ApiTokensService, 'authenticate'>; oidcPaths?; runTurn? }
```

- `authenticate`: `const raw = apiTokenFromHeader(request.headers.authorization)`; si hay `raw` → `apiTokens.authenticate(raw)`; `null` → `UnauthorizedError('Invalid API token')`; si no → `getSession` como hoy.
- Puente `/api/auth/*`: si `apiTokenFromHeader(...)` no es `null` → `ForbiddenError` antes de construir el `Request` (sin verificar el token: no se gasta una consulta y ninguna ruta de cuenta acepta tokens).

`service.authenticate(raw, now = new Date()): SessionUser | null` — quita el prefijo, `parseFeedToken`, `findBySelector` (usuario activo), `verifierMatches`, `expiresAt === null || now < expiresAt`; si pasa, `touch(id, now)` y devuelve el usuario con los campos de `SessionUser` (`id`, `name`, `email`, `emailVerified`, `image`, `role`, `createdAt`, `updatedAt`).

## Rate limit

El límite global ya cuenta toda ruta `/api` por IP (`app.ts`), antes de autenticar; las peticiones con token entran en ese mismo cubo sin cambios (R20 se cubre con un test). No se añade límite por token.

## Impacto en UI

Ninguno; #117 consumirá los esquemas de `@ikrive/shared`.

## Decisiones a validar (Gate 1)

1. **Implementación propia** en vez de `@better-auth/api-key` (ver arriba).
2. **Cabecera** `Authorization: Bearer ikv_…` en vez de `X-API-Key`.
3. **Rutas** bajo `/api/me/api-tokens` (junto a `/me/export` y `/me/import`).
4. **Caducidad** opcional, `expiresInDays` de 1 a 365; sin ella el token no caduca.
5. **Revocar = borrar** la fila (sin historial de revocados).
6. **Qué cuenta como «cuenta»:** todo `/api/auth/*` responde 403 a un token (también `get-session`, `sign-out`). `GET /api/me`, `/api/settings`, `/api/me/export`, `/api/me/import`, la configuración del feed iCal y los enlaces de informe **sí** se permiten: son datos del usuario y no cambian credenciales.
7. **Puente:** 403 a cualquier `Bearer ikv_…`, aunque el token sea inválido (no 401).
8. **`last_used_at`** se escribe en cada petición autenticada (una UPDATE por petición; aceptable en SQLite para el tráfico de una integración).
9. **Rate limit** por IP compartido con la web, no por token.

## Riesgos

- Que una ruta nueva use `authenticate` donde debería usar `requireSession`. Mitigación: `requireSession` documentado en el JSDoc del decorador; #118 enumerará las rutas.
- Un token filtrado da acceso a todos los datos del usuario hasta que se revoque; por eso no se devuelve más que al crearlo y se puede poner caducidad.
- La cabecera `authorization` no se registra en los logs (los serializadores de `lib/logging.ts` no la incluyen); no cambia.

## Fuera de alcance

- UI de Ajustes (#117) y OpenAPI (#118).
- Permisos o scopes por token, límite de tokens por usuario, rate limit por token.
- Tokens con acceso de administrador.
