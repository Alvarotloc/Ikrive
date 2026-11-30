# Requirements — api-request-hardening

«Grafía»: forma de escribir el destino de la petición (codificada, con `..`, con `\`, en forma absoluta). «Rutas OIDC»: las que ya trata aparte #91 (`/api/auth/callback/*` y `/api/auth/oidc/*`, resueltas). «Escapado»: en la consola, cada carácter de control, de formato o separador de línea o párrafo Unicode (`Cc`, `Cf`, `Zl`, `Zp`) aparece como texto visible (`\n`, `\u{85}`).

## Límite

## R1
CUANDO una petición llega a una ruta registrada bajo `/api/`, el sistema DEBE contarla en el límite global de 300/min por IP, en el mismo contador para todas las grafías, salvo en las rutas con límite propio (R2), donde ese límite sustituye al global.

## R2
CUANDO una petición llega con cualquier grafía a una ruta con límite propio (`/api/public/reports/:token` y el PDF del informe de venta), el sistema DEBE aplicarle ese límite.

## R3
El sistema NO DEBE contar ni limitar los estáticos de la SPA ni su fallback, con cualquier grafía, aunque el límite de la API esté agotado.

## R4
El sistema DEBE conservar el comportamiento de CORS: cabeceras solo si la URL, tal como llega, empieza por `/api/` y el origen está en `TRUSTED_ORIGINS`.

## R5
El sistema DEBE conservar la respuesta de las peticiones sin ruta: 404 `problem+json` si la URL, tal como llega, empieza por `/api/`, y la SPA en los demás GET.

## Consola

## R6
CUANDO Better Auth escribe un registro fuera de las rutas OIDC, el sistema DEBE escribirlo escapado y en una sola línea, con independencia de si el valor viene de la query, de una cabecera o del cuerpo y de si llega en el mensaje o en un argumento.

## R7
SI una petición a una ruta de auth que no es OIDC provoca un error inesperado ENTONCES el sistema DEBE escribirlo una sola vez, escapado y con su tipo, mensaje y pila.

## R8
SI una petición a una ruta de auth que no es OIDC provoca un error inesperado ENTONCES el sistema DEBE responder igual que antes de esta feature (500, mismo `content-type` y mismo cuerpo).

## R9
El sistema DEBE conservar los valores visibles en el registro de las rutas que no son OIDC (`Invalid callbackURL: <valor>`, `Invalid origin: <valor>`).

## Rutas OIDC y cierre

## R10
El sistema DEBE conservar en los endpoints OIDC el límite de 20/min por IP y endpoint, con cualquier grafía.

## R11
El sistema DEBE conservar sin cambios lo que las rutas OIDC escriben en la consola y en el log.

## R12
El sistema DEBE dejar `pnpm harness --full` en verde.

## Cobertura del acceptance

| acceptance | Requirements |
|---|---|
| El límite global cuenta toda petición que llega a un endpoint, con test por socket | R1, R2 (R4 y R5: lo demás que usa `isApiRequest` no cambia) |
| Los estáticos siguen exentos | R3 |
| Nada de la query ni de las cabeceras sin escapar; un salto de línea no inserta líneas | R6, R7, R8, R9 |
| Límite y logs OIDC de #91 sin cambios | R10, R11 |
| `pnpm harness --full` en verde | R12 |
