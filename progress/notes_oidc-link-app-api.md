# Notas para el Gate 1 de #100 oidc-link-app-api

Aprobadas para anotar en el Gate 2 de #108 («merge con propuestas»). El spec no está cambiado ni aprobado: el `spec-author` debe recogerlas antes de su Gate 1.

1. **`runTurn` solo en el callback:** ningún test de los cuatro ficheros nuevos de la API falla si se aplica a todas las rutas (`apps/api/src/plugins/auth.ts`, mutación superviviente del reviewer de #108). Añadir un test y su mutación.
2. **Sonda de T12 de #108:** el control «HMAC pendiente al acabar» (`hmacLeft`) no tiene un caso positivo en `detects an external wait`. Añadirlo al reutilizar la sonda en T32.
3. **Design, línea 51** (leído por el spec-author, no medido): se queda corta. `getSessionFromCtx` verifica `session_token` y, si llega firmada, `dont_remember`; si toca refrescar la sesión, la actualiza en BD y pasa por `setSessionCookie` (otra verificación posible y una firma). Los «una a tres» de #108 no valen para `link`.
4. **T32:** no recorre `dont_remember` ni el refresco de la sesión.

Las pasadas con carga que pida el spec se avisan al humano antes de lanzarlas (regla de `AGENTS.md`).
