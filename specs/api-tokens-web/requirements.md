# Requirements — api-tokens-web

> Feature 117 (fase 10). Tarjeta de Ajustes para crear, ver y revocar los tokens personales de API de #116 (`api-tokens-api`, ya en `main`).
> «Tarjeta» = la tarjeta «Tokens de API» de `/settings`. «Modo local» = `isLocalMode()` (app nativa en «En este teléfono»). Rutas de la API: `GET`/`POST /api/me/api-tokens` y `DELETE /api/me/api-tokens/:id` (esquemas `createApiTokenSchema`, `apiTokenSchema` y `apiTokenSecretSchema` de `@ikrive/shared`).

## Capa de datos

## R1
El sistema DEBE ofrecer en `DataSource` la operación `apiTokens` (`list`, `create`, `revoke`), que en `http.ts` llama a `GET /api/me/api-tokens`, `POST /api/me/api-tokens` y `DELETE /api/me/api-tokens/:id`.

## R2
MIENTRAS la app está en modo local, el sistema DEBE rechazar `apiTokens.list`, `apiTokens.create` y `apiTokens.revoke` con el Problem 501 de `unsupported()` sin ejecutar ninguna sentencia en la base local.

## Visibilidad

## R3
MIENTRAS la app no está en modo local, la página de Ajustes DEBE mostrar la tarjeta con su título y una descripción que explica que el token se envía como `Authorization: Bearer` y que no da acceso a la administración ni a la cuenta.

## R4
MIENTRAS la app está en modo local, la página de Ajustes NO DEBE mostrar la tarjeta ni pedir `/api/me/api-tokens`.

## Crear

## R5
La tarjeta DEBE ofrecer un formulario con un campo «Nombre» y un selector «Caducidad» con las opciones «Sin caducidad» (por defecto), 30, 90, 180 y 365 días.

## R6
CUANDO el usuario envía el formulario con un nombre válido, el sistema DEBE enviar `POST /api/me/api-tokens` con `name` y, solo si eligió una caducidad, `expiresInDays`.

## R7
SI el nombre está vacío (tras recortar espacios) o supera 100 caracteres ENTONCES el sistema DEBE mostrar el error en el campo «Nombre» (`aria-invalid`) sin enviar ninguna petición.

## R8
CUANDO la creación responde 201, el sistema DEBE mostrar el valor del token en un campo de solo lectura con un aviso de que solo se muestra esta vez, y vaciar el formulario.

## R9
MIENTRAS se muestra el valor de un token recién creado y `navigator.clipboard` está disponible, el sistema DEBE ofrecer un botón «Copiar» que copia exactamente ese valor y confirma con un toast.

## R10
El sistema NO DEBE mostrar el valor de un token en la lista ni después de volver a montar la tarjeta (volver a Ajustes o recargar).

## R11
SI la creación falla ENTONCES el sistema DEBE mostrar un toast de error y conservar lo escrito en el formulario.

## R12
CUANDO la creación termina bien, el sistema DEBE volver a pedir la lista de tokens.

## Listar

## R13
CUANDO la lista de tokens se carga, la tarjeta DEBE mostrar por cada token su nombre, su fecha de creación, su último uso («Nunca usado» si es `null`) y su caducidad («Sin caducidad» si es `null`, «Caducó el …» si ya pasó y «Caduca el …» si no).

## R14
MIENTRAS la lista de tokens está vacía, la tarjeta DEBE mostrar un texto que indica que no hay tokens.

## R15
SI la lista de tokens no se puede cargar ENTONCES la tarjeta DEBE mostrar un mensaje de error en su interior sin impedir el uso del resto de Ajustes.

## Revocar

## R16
CUANDO el usuario pulsa «Revocar» en un token, el sistema DEBE pedir confirmación en un diálogo que nombra el token, y no enviar nada si se cancela.

## R17
CUANDO el usuario confirma la revocación, el sistema DEBE enviar `DELETE /api/me/api-tokens/:id`, mostrar un toast de éxito y volver a pedir la lista.

## R18
SI la revocación falla ENTONCES el sistema DEBE mostrar un toast de error y mantener el token en la lista.

## R20
CUANDO se revoca el token cuyo valor se está mostrando tras crearlo, el sistema DEBE dejar de mostrar ese valor.

## Textos

## R19
El sistema DEBE tener todos los textos de la tarjeta en `es.json` y `en.json` con las mismas claves.

## Tabla de acceptance

| Acceptance | Requirements |
|---|---|
| Desde Ajustes se crea un token con nombre y caducidad opcional, y el valor se muestra una sola vez con un botón de copiar | R1, R5, R6, R7, R8, R9, R10, R11, R12 |
| La lista muestra nombre, fecha de creación, último uso y caducidad, y revocar pide confirmación | R1, R13, R14, R15, R16, R17, R18, R20 |
| La sección no aparece en el modo local | R2, R3, R4 |
| Tests de componente cubren crear, mostrar una vez y revocar | R6, R8, R9, R10, R16, R17 (T6–T8) |
| Todos los textos existen en es y en | R19 |
| pnpm harness --full pasa en verde | T12 |
