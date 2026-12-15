# Review — #116 api-tokens-api

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/api/test/api-tokens.test.ts` › `stores only the selector and the verifier hash` (fila con `userId`, `name`, `selector`, `verifierHash`) y `deletes the tokens with the user` (la cascada deja solo la fila del admin). La migración `0017_api_tokens.sql` la genera drizzle-kit (FK `ON DELETE cascade`, índice único del selector); `when` del journal posterior a 0016.
- R2: [x] `stores only the selector and the verifier hash`: `verifierHash` = SHA-256 hex del verificador; ningún campo de la fila contiene el verificador ni el secreto.
- R3: [x] `packages/shared/src/schemas/api-tokens.test.ts` (4 tests de límites: recorte, 1/100/101, `'   '`, 1/365, 0/366/1.5) + `creates a token` (nombre recortado en la respuesta).
- R4: [x] `rejects invalid tokens`: 5 cuerpos inválidos → 400 problem+json y tabla vacía.
- R5: [x] `creates a token`: 201, `token` con `^ikv_[0-9a-f]{80}$`, `lastUsedAt`/`expiresAt` null sin caducidad, `expiresAt - createdAt` = 30 días exactos.
- R6: [x] `lists only own tokens without the value`: el cuerpo del listado no contiene el secreto de ningún token y es igual a los 201 sin `token`. La única otra respuesta con datos del token es el listado (DELETE devuelve cuerpo vacío, comprobado en `revokes a token`).
- R7: [x] `lists only own tokens without the value`: orden más reciente primero, igualdad exacta de campos, token ajeno ausente.
- R8: [x] `revokes a token`: 204 vacío, desaparece del listado y el token borrado da 401.
- R9: [x] `returns 404 for unknown or foreign tokens`: 404 problem+json, la fila ajena sigue y el token ajeno funciona.
- R10: [x] `requires authentication`: POST (también con cuerpo inválido → 401, no 400), GET y DELETE → 401.
- R11: [x] `acts as its user`: POST odómetro con token → 201 y lectura visible con la cookie del dueño; listado solo con sus vehículos; esquema `bearer` en minúsculas.
- R12: [x] `hides other users' data`: GET y POST sobre vehículo ajeno → 404, sin lectura creada.
- R13: [x] `rejects invalid tokens with the same 401`: mal formado, selector desconocido, verificador alterado, revocado, caducado y dueño desactivado → 401 problem+json con cuerpos idénticos; al reactivar vuelve a funcionar.
- R14: [x] `compares the verifier in constant time` (spy en `crypto.timingSafeEqual`); el servicio usa `verifierMatches`.
- R15: [x] `records the last use`: `lastUsedAt` del listado dentro de [before, after] e igual al de la fila.
- R16: [x] `keeps native session bearer tokens working`: `set-auth-token` de sign-in → `GET /api/vehicles` 200 con sus vehículos y gestión de tokens permitida.
- R17: [x] `forbids admin routes even for an admin`: `GET /api/admin/users` y `POST /api/admin/jobs/reminders/run` → 403; con cookie el mismo admin entra.
- R18: [x] `forbids managing tokens with a token`: POST (válido e inválido), GET y DELETE → 403 y la tabla no cambia (salvo `lastUsedAt`).
- R19: [x] `forbids account routes`: `change-password`, `update-user`, `get-session` → 403, también con un `ikv_` inválido; la contraseña antigua sigue entrando y el nombre no cambia. En código, el 403 se lanza antes de construir el `Request` hacia Better Auth.
- R20: [x] `counts token requests in the API rate limit`: 300 × 200 y la 301.ª → 429 (IP propia, justificado en el impl).

## Tasks
- T1..T12: [x]

## Checkpoints
- C1: [x] harness OK, una feature activa (#116 `in_progress`), rama `feat/api-tokens-api`.
- C2: [x] spec completo en EARS, tabla cubre todos los acceptance, tasks `[x]`, cada R con test leído.
- C3: [x] el diff toca solo los archivos de la tabla de `design.md` (+ `progress/`). Sin refactors ajenos (el reindentado de `plugins/auth.ts` viene de envolver el `fp(...)` con la nueva opción).
- C4: [x] módulo `modules/api-tokens/{routes,service,repository}.ts`, cableado en `app.ts`, esquemas de `@ikrive/shared`, propiedad en `delete(userId, id)` → 404, errores `AppError`, esquema en `db/schema/` + migración generada, tests unitarios en shared. Web: no aplica.
- C5: [x] sin `any`/`@ts-ignore`/`console.log`; fechas como ISO de instante (no son fechas sin hora); sin ficheros subidos.
- C6: [x] `pnpm harness --full` en verde (ejecutado por mí: api 912, web 1062…); tests con SQLite en memoria vía `createTestApp`, sin mocks de BD. Sin UI: no hay capturas.
- C7: [x] `impl_api-tokens-api.md` con archivos, mapa R→test, salida y desviaciones; `current.md` describe la sesión; PLAN.md no requiere cambios (no cierra fase).

## Hallazgos
Ninguno bloqueante. Puntos verificados específicamente:
- **Ningún token llega a Better Auth:** `authenticate` decide por `apiTokenFromHeader` antes de `getSession`; el puente `/api/auth/*` lanza 403 antes de crear el `Request`. No hay más llamadas a `auth.api.*` en `src/` (solo `getSessionFromCtx` dentro de endpoints de Better Auth, que ya quedan detrás del puente).
- **Admin/cuenta/gestión:** `requireAdmin` se apoya en `requireSession`; `admin-users` y `admin` usan `requireAdmin`; no hay comprobaciones de rol fuera de él.
- **Desactivados:** `findBySelector` hace join con `user` + `activeUserFilter`; mismo 401.
- **Valor del token:** solo en la 201; el listado usa `apiTokenSchema` (sin `token`) como response schema; el serializador de logs no incluye cabeceras y el `UnauthorizedError` no incluye el valor.
- **Bearer de sesión:** cualquier valor sin `ikv_` sigue el camino anterior (R16 probado).

## Avisos para el humano (no bloquean)
- `modules/admin/routes.ts` usa `preHandler: app.requireAdmin` (preexistente): una petición con token y parámetros/cuerpo inválidos recibe 400 antes del 403. No filtra nada (no ejecuta el handler), pero si se quiere el 403 siempre, bastaría con pasarlo a `preValidation` como en `admin-users`.
- Por la decisión 6 del design, un token puede leer y modificar los canales de notificación (URLs de webhook, tokens de bots) y usar `/me/export` y `/me/import`. Es lo aprobado en Gate 1; conviene que #117/#118 lo expliquen al usuario.
- `last_used_at` hace un UPDATE por petición con token (decisión 8 aceptada).

## Cambios requeridos
Ninguno.
