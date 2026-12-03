# Requirements — rate-limit-head-get

«Rutas de PDF»: las dos rutas con límite propio de 10/min por IP, `GET /api/public/reports/:token` (informe público) y `GET /api/vehicles/:id/report.pdf` (informe de venta, con sesión). «Grafía»: forma de escribir el destino (`/api/…`, `/%61pi/…`, forma absoluta), como en `api-request-hardening`.

## HEAD

## R1
CUANDO llega una petición HEAD a una ruta de PDF, con cualquier grafía, el sistema DEBE responder 405 `application/problem+json` con la cabecera `Allow: GET` (en el informe de venta, tras comprobar la sesión como el GET).

## R2
CUANDO llega una petición HEAD a una ruta de PDF, el sistema NO DEBE generar el PDF.

## R3
CUANDO llega una petición HEAD a una ruta de PDF, el sistema DEBE contarla en el límite global de 300/min por IP y no en el límite propio de 10/min de esa ruta.

## GET

## R4
CUANDO un cliente alterna HEAD y GET a una ruta de PDF desde la misma IP, el sistema DEBE responder 429 al undécimo GET del minuto, con un único contador para todas las grafías.

## R5
CUANDO llega un GET válido a una ruta de PDF, el sistema DEBE responder como hoy: 200 `application/pdf` con las mismas cabeceras (`content-disposition`, `cache-control: private, no-store`, `x-content-type-options: nosniff` y, en el informe público, `x-robots-tag: noindex`).

## Límites que no cambian

## R6
El sistema DEBE conservar el límite global de 300/min por IP en el resto de rutas de `/api/`, con HEAD y GET en el mismo contador.

## R7
El sistema DEBE conservar el límite de las rutas OIDC (20/min por IP y endpoint, todos los métodos en el mismo contador) y el de Better Auth en producción.

## Verificación

## R8
CUANDO se construye la app, el sistema DEBE registrar toda ruta GET con `config.rateLimit` propio con `exposeHeadRoute: false`, de modo que su HEAD, si existe, sea una ruta explícita sin `config.rateLimit` propio y no el HEAD automático de Fastify.

## R9
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| En /api/public/reports/:token y en el PDF del informe de venta, HEAD y GET comparten un único contador de 10/min por IP, o HEAD deja de estar disponible en ellas, y un test por socket real lo comprueba | R1, R3, R4 |
| Un HEAD a esas rutas no genera el PDF | R2 |
| El GET conserva su respuesta y sus cabeceras, y el límite global de 300/min y el de OIDC no cambian | R5, R6, R7 |
| pnpm harness --full pasa en verde | R9 |
| (Gate 1, humano) Un test impide que una ruta con límite propio vuelva a tener el HEAD automático | R8 |
