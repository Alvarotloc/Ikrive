# Requirements — oidc-login-web

Cliente del login OIDC cuyo servidor está en `main` (#91, #108, #100; contrato en `specs/oidc-link-app-api/design.md`, «Contrato HTTP completo para #92»). «Web» es el build web (mismo origen, cookie). «App» es la APK en modo «Mi servidor» (`isNativeApp()` y un servidor guardado, sesión por token). «auth-config» es `GET /api/public/auth-config`. «Verifier pendiente» es el que guarda la app al iniciar un login OIDC (design, D3). «Mensaje de un código» es el texto de `auth.oidcErrors.<código>`; un valor que no está en `OIDC_ERROR_CODES` usa el de `provider_error`.

## Botón en el login

## R1
CUANDO `/login` se abre y auth-config devuelve `oidc: { name }`, el sistema DEBE mostrar, junto al formulario de contraseña, un botón «Entrar con <name>».

## R2
SI auth-config devuelve `oidc: null`, responde 404 (servidor anterior) o falla ENTONCES el sistema NO DEBE mostrar el botón OIDC, y el login con contraseña sigue disponible.

## R3
CUANDO en la web el usuario pulsa el botón OIDC, el sistema DEBE navegar (`location.assign`, no `fetch`) a `/api/auth/oidc/login`.

## R4
CUANDO en la app el usuario pulsa el botón OIDC, el sistema DEBE guardar un verifier pendiente nuevo y abrir en el navegador del sistema `<servidor>/api/auth/oidc/login?client=app&code_challenge=<challenge>`.

## R5
El sistema DEBE generar el verifier con 32 bytes aleatorios en base64url sin relleno (43 caracteres) y el challenge como el SHA-256 del verifier en base64url sin relleno (S256, RFC 7636).

## Errores en el login

## R6
CUANDO `/login` se abre con `?oidc_error=<código>`, el sistema DEBE mostrar el mensaje de ese código en un `role="alert"`, sin mostrar el valor recibido.

## R7
El sistema DEBE definir un mensaje no vacío en es y en para cada código de `OIDC_ERROR_CODES`.

## R8
El mensaje de `account_not_linked` DEBE decir que se entre con la contraseña y se vincule la cuenta en Ajustes, desde la web.

## Página `/app-login`

## R9
CUANDO `/app-login` se abre con `#code=<código>` (`^[A-Za-z0-9_-]{1,256}$`), el sistema DEBE mostrar el aviso «si no has iniciado tú este inicio de sesión en la app, cierra esta página» y un enlace «Abrir la app» a `com.ikrive.app://oidc?code=<código>`, sin abrirlo hasta que el usuario lo toque.

## R10
CUANDO `/app-login` se abre con un fragmento, el sistema DEBE quitarlo de la URL y del historial (`replace`) conservando su contenido en la página.

## R11
CUANDO `/app-login` se abre con `#error=<valor>`, el sistema DEBE mostrar el mensaje de ese código y un enlace «Volver a la app» a `com.ikrive.app://oidc?error=<código>`, con `provider_error` si el valor no está en `OIDC_ERROR_CODES`.

## R12
SI `/app-login` se abre sin fragmento o con uno sin un `code` o `error` válidos ENTONCES el sistema NO DEBE mostrar ningún enlace a la app.

## Vuelta a la app

## R13
La APK DEBE declarar en `MainActivity` un intent filter `VIEW` con las categorías `DEFAULT` y `BROWSABLE`, el esquema `com.ikrive.app` y el host `oidc`.

## R14
SI llega a la app un enlace que no es `com.ikrive.app://oidc` con exactamente uno de `code` (`^[A-Za-z0-9_-]{1,256}$`) o `error` ENTONCES el sistema DEBE ignorarlo sin hacer ninguna petición ni tocar el verifier pendiente.

## R15
SI llega a la app un enlace válido y no hay verifier pendiente, tiene más de 10 minutos o es de otro servidor que el guardado ENTONCES el sistema NO DEBE hacer ninguna petición ni cambiar de pantalla.

## R16
CUANDO la app recibe un enlace válido con verifier pendiente, el sistema DEBE borrar el verifier del almacenamiento antes de cualquier petición, de modo que no quede ni tras un canje correcto ni tras uno fallido.

## R17
CUANDO la app recibe `?code=` con un verifier pendiente vigente del servidor actual, el sistema DEBE enviar `POST /api/auth/oidc/exchange` `{ code, codeVerifier }` y, con un 200, guardar el token de `set-auth-token`, iniciar la sesión y navegar a `/`.

## R18
SI el canje responde con error o no llega al servidor ENTONCES el sistema DEBE navegar a `/login?oidc_error=<código>`: `account_disabled` con un 403 sin `code`, `flow_expired` con un 400 `INVALID_CODE` y `provider_error` en los demás casos.

## R19
CUANDO la app recibe `?error=<código>` con un verifier pendiente vigente del servidor actual, el sistema DEBE navegar a `/login?oidc_error=<código>`.

## R20
CUANDO la app arranca en frío desde un enlace `com.ikrive.app://oidc`, el sistema DEBE tratar la URL de lanzamiento igual que un enlace recibido con la app abierta.

## Vinculación en Ajustes

## R21
MIENTRAS el usuario está en Ajustes en la web y auth-config devuelve `oidc: { name }`, el sistema DEBE mostrar la sección de vinculación con el estado «Vinculada» si `GET /api/auth/list-accounts` incluye una cuenta con `providerId: 'oidc'`, y «Sin vincular» si no.

## R22
DONDE la app nativa, o con auth-config sin OIDC, el sistema NO DEBE mostrar la sección de vinculación ni pedir `list-accounts`.

## R23
CUANDO el usuario pulsa «Vincular» en la sección, también con la cuenta ya vinculada, el sistema DEBE enviar `POST /api/auth/oidc/link` sin cuerpo y navegar a la `url` de la respuesta.

## R24
SI `POST /api/auth/oidc/link` falla ENTONCES el sistema DEBE mostrar un error sin navegar: el mensaje de `provider_unavailable` con un 503 y el error genérico en los demás casos.

## R25
CUANDO Ajustes se abre con `?oidc=linked`, el sistema DEBE mostrar una confirmación de cuenta vinculada y quitar el parámetro de la URL.

## R26
CUANDO Ajustes se abre con `?oidc_error=<valor>`, el sistema DEBE mostrar el mensaje de ese código y quitar el parámetro de la URL.

## Textos y documentación

## R27
El sistema DEBE tener todos los textos nuevos en `es.json` y en `en.json` con las mismas claves.

## R28
La guía de autoalojamiento DEBE tener una sección de OIDC con las variables, el `redirect_uri` que hay que registrar y un ejemplo completo con un proveedor.

## R29
La guía DEBE avisar de que, si el proveedor recicla direcciones de email, quien herede una podría vincularse a la cuenta de Ikrive que la usaba.

## R30
La guía DEBE avisar de que el log de accesos de un proxy inverso registra la query del callback de OIDC.

## R31
`pnpm harness --full` DEBE terminar en verde.

## R32
CUANDO `/login` se abre con `?oidc_error=<código>`, el sistema DEBE quitar el parámetro de la URL sin añadir una entrada al historial y conservar el mensaje en el `role="alert"`.

## Cobertura del acceptance

| acceptance | Requirements |
|---|---|
| El botón aparece solo con OIDC activo y muestra el nombre del proveedor | R1, R2 |
| El flujo funciona en la web y vuelve a la app Android en «Mi servidor» con sesión por token | R3, R4, R5, R9, R13, R17, R20 |
| Un error del proveedor vuelve al login con un mensaje comprensible | R6, R11, R18, R19, R32 |
| La guía documenta las variables y un ejemplo de proveedor | R28 |
| Todos los textos existen en es y en | R7, R27 |
| Ajustes permite vincular desde una sesión web e indica si ya está vinculada | R21–R26 |
| `/app-login` pide un toque antes de abrir la app y avisa de cerrarla si no se ha iniciado el login | R9, R10, R12 |
| Cada código de `OIDC_ERROR_CODES` tiene su mensaje y `account_not_linked` explica cómo vincular | R6, R7, R8 |
| La guía avisa del reciclado de emails y del access log del proxy | R29, R30 |
| La app solo canjea con un verifier pendiente propio y lo borra tras usarlo, también si el canje falla | R14, R15, R16 |
| `pnpm harness --full` en verde | R31 |
