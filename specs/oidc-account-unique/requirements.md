# Requirements — oidc-account-unique

Separada de `oidc-link-app-api` (#100). Sustituye el riesgo «Logins concurrentes» que aceptaba el design de #91. «Duplicadas»: filas de `account` con la misma pareja `(provider_id, account_id)`. «Turno»: ver `design.md` › Cola.

## Índice y migración

## R1
El sistema DEBE tener un índice único `(provider_id, account_id)` en `account`, creado por las mismas migraciones en la API y en la base local del móvil.

## R2
CUANDO la base que se migra tiene duplicadas, el sistema DEBE aplicar la migración sin error, en la API y en el modo local, y dejar como mucho una fila por pareja sin tocar las no duplicadas.

## R3
CUANDO las duplicadas son del mismo usuario, la migración DEBE conservar la más antigua (menor `rowid`), de modo que siga valiendo la contraseña con la que ya entraba, salvo las `credential` cuyo `account_id` no es su `user_id`, que conserva todas con su hash y sin que ninguna valga para entrar, ni antes ni después.

## R4
CUANDO las duplicadas son de usuarios distintos y no son `credential`, la migración DEBE borrarlas todas, sin tocar los usuarios ni sus demás filas.

## R5
CUANDO las duplicadas `credential` son de usuarios distintos, la migración DEBE conservar, con su hash, al menos una fila por usuario (todas las que tengan un `account_id` que no es su `user_id`, como en R3) sin que valga ninguna contraseña que antes no valía.

## Concurrencia

## R6
CUANDO dos logins de una identidad sin vincular (alta o vinculación por email) terminan a la vez, también con emails distintos, el sistema DEBE dejar un solo usuario y una sola fila de esa identidad y dar sesión a los dos.

## R7
CUANDO varias altas por OIDC terminan a la vez en una instancia vacía, también de identidades distintas, el sistema DEBE dejar un solo usuario con rol `admin`.

## R8
SI el INSERT en `account` de un callback OIDC choca con el índice ENTONCES el sistema DEBE terminar en `/login?oidc_error=provider_error`, sin 500, sesión, vínculo ni usuario nuevo sin cuenta.

## R9
MIENTRAS un login espera al proveedor, el sistema DEBE terminar los demás logins sin esperarlo.

## R10
CUANDO una petición pide el turno más de una vez, también a la vez, el sistema DEBE dárselo una sola vez, sin bloquearla y sin dejar pasar ninguna de las llamadas antes de tenerlo.

## R11
MIENTRAS una petición tiene el turno, el sistema NO DEBE esperar a nada externo al proceso: ni red, ni temporizadores, ni ficheros fuera de SQLite, ni otra petición.

## R12
CUANDO una petición con el turno, o esperándolo, acaba con éxito, con error o con el cliente desconectado, el sistema DEBE soltarlo una vez terminada su última escritura.

## R13
SI se pide el turno fuera de un callback OIDC en curso (sin petición o con ella ya terminada) ENTONCES el sistema DEBE rechazarlo sin tomarlo.

## R14
El sistema DEBE dejar `pnpm harness --full` en verde.

## Cobertura del acceptance

| acceptance | Requirements |
|---|---|
| Índice único, misma migración en API y móvil | R1, R2 |
| La migración no falla, conserva contraseñas sin activar otras y no da cuenta a una identidad repetida | R2–R5 |
| Dos logins simultáneos: un usuario, una fila, dos sesiones; un solo administrador | R6, R7 |
| Choque con el índice: `provider_error`, sin 500 ni huérfanos | R8 |
| Esperar al proveedor no bloquea; pedir el turno dos veces tampoco | R9, R10, R12, R13 |
| Con el turno no se espera a nada externo | R11 |
| `pnpm harness --full` en verde | R14 |
