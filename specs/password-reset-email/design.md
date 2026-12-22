# Design — password-reset-email

Better Auth (BA) 1.7.7. «Medido» = comprobado en un script fuera del repo, con una copia de la API y las opciones de BA de este diseño. «Leído» = visto en el código instalado de BA.

**Resumen:** se usan los endpoints de BA. Nosotros ponemos el correo (`Mailer` de #124), un enlace propio hacia la SPA y las reglas que BA no trae: cuentas desactivadas, tope por cuenta y respuesta uniforme. No hay migración ni dependencias nuevas.

## Decisiones a validar (Gate 1)

| # | Decisión | Recomendación y motivo |
|---|---|---|
| 1 | **Una cuenta que solo entra con OIDC no recibe correo** (R9). | Mantenerlo. BA le crearía una contraseña al restablecer (medido), y así alguien dado de baja en el proveedor podría seguir entrando. Coincide con #135. Coste: esa persona ve el aviso genérico y no le llega nada. |
| 2 | **Tope de 3 enlaces vigentes por cuenta** (R10), además del límite por IP. No está en el acceptance. | Incluirlo. La IP se puede falsear si el proxy no sobrescribe `X-Forwarded-For`, y sin tope se podría llenar el buzón de alguien. Nadie puede bloquear la recuperación así: los 3 enlaces enviados siguen valiendo. El cuarto no avisa de que no se envía, así que el texto de la web lo explica. |
| 3 | **Los tokens de API, el feed iCal y los enlaces públicos siguen funcionando** (R23). | Igual que al cambiar la contraseña en #135. Pesa más aquí si se restablece porque alguien entró en la cuenta: el correo recuerda revisar los tokens. |
| 4 | **Todas las peticiones tardan al menos 300 ms** (R6). | Incluirlo. BA solo escribe en la base si la cuenta existe. Medido en memoria (tmpfs): 1,34 ms frente a 1,24 ms de mediana; en disco puede ser más, porque cada escritura se sincroniza. Quitarlo ahorra una línea y deja esa diferencia. |
| 5 | **Tras restablecer hay que iniciar sesión.** | Es lo que hace BA. Entrar solo daría una sesión a quien tenga el enlace. |
| 6 | **Caducidad de 1 hora.** | Es el valor por defecto de BA; queda explícito. |
| 7 | **E2E con un servidor SMTP falso** (T17). Necesita `pnpm build` y Chromium. | Ejecutar solo ese fichero y su `setup`, con `--workers=1`. No hay pruebas de estrés ni tandas en paralelo. |

**Fuera de esta feature, pero conviene saberlo:** el registro ya revela si un correo tiene cuenta. `POST /sign-up/email` responde 422 `USER_ALREADY_EXISTS…` si existe, **también con `DISABLE_SIGNUP=true`**, donde uno nuevo recibe 403 (medido). La respuesta uniforme de aquí no lo arregla. Propongo una feature aparte.

## Cómo queda el flujo

1. Login → «He olvidado mi contraseña» → `/forgot-password` → petición con `{ email }`.
2. BA crea el token (24 caracteres aleatorios) en `verification` y llama a `sendResetPassword`. Ahí se comprueba la cuenta y se lanza el envío **sin esperarlo**.
3. El correo lleva `<BASE_URL>/reset-password#token=…`, que abre la SPA en el navegador, también si se pidió desde la app.
4. El usuario fija la contraseña → restablecimiento con `{ token, newPassword }` → login.

| Tema | Solución |
|---|---|
| **Sin SMTP** | `disabledPaths` de BA: 404 antes de mirar el cuerpo (medido). Hoy la petición responde 400 y el restablecimiento está abierto |
| **La web lo sabe** | `passwordReset` en `/api/public/auth-config`, que el login ya consulta para OIDC. `emailEnabled` de `/api/config` exige sesión |
| **`GET /reset-password/:token` de BA** | Se cierra siempre: no se usa, dice si un token vale y lo llevaría en la URL. `disabledPaths` compara rutas exactas y no cubre el parámetro, así que lo cierra un plugin mínimo con `onRequest` (medido) |
| **Origen del enlace** | Se construye con `config.BASE_URL` y se ignora la `url` de BA. Un `redirectTo` ajeno recibe 403, exista o no la cuenta; uno de confianza no cambia nada. Con `Host` falso no cambia el enlace |
| **Token en el fragmento** | No llega al servidor, al log del proxy ni a `Referer`. Un escáner de correo que abra el enlace no lo gasta: solo lo gasta el POST |
| **Un solo uso** | BA borra la fila en una transacción antes de cambiar la contraseña. Dos usos a la vez: un 200 y un 400 (medido) |
| **Guardado** | `storeIdentifier: 'hashed'` solo para el prefijo `reset-password:`. El resto (estado de OIDC) sigue igual |
| **Desactivado al pedirlo** | `sendResetPassword` borra la fila y no envía |
| **Desactivado después** | `disable()` borra sus filas pendientes en la misma transacción que sus sesiones |
| **Sesiones** | `revokeSessionsOnPasswordReset: true` borra todas, de la web y de la app (medido: 0 sesiones y ninguna cookie nueva) |
| **Rate limit** | Reglas de BA por IP, solo en producción (medido: 3 y 429; 10 y 429). Si BA no ve la IP, el cupo es común, como en el login |
| **Idioma** | `userSettings.locale` de la cuenta, como los avisos |
| **2FA y otros métodos** | No hay 2FA ni passkeys. Una cuenta con contraseña y OIDC conserva los dos accesos |

## Cambios por capa

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `src/schemas/auth.ts` | `authConfigSchema` añade `passwordReset: z.boolean().default(false)` |
| api | `src/password-reset/service.ts` (nuevo) | `createPasswordReset` |
| api | `src/password-reset/messages.ts` (nuevo) | Asunto y texto por idioma |
| api | `src/auth.ts` | Cuarto parámetro `passwordReset`, opciones de BA, rutas cerradas y límites |
| api | `src/plugins/auth.ts` | Mínimo de 300 ms en la petición |
| api | `src/app.ts` | Un solo `mailer`, creado antes que `auth` y compartido con el dispatcher |
| api | `src/modules/auth-config/routes.ts` | `passwordReset` |
| api | `src/modules/admin-users/repository.ts` | `disable()` borra `verification` con `value = id` |
| web | `src/routes/login.tsx` | Enlace bajo la contraseña |
| web | `src/routes/{forgot-password,reset-password}.tsx` (nuevos) | Las dos páginas |
| web | `src/features/auth/password-reset.ts` (nuevo) | Esquemas, lectura del fragmento y errores |
| web | `src/lib/data-source/{types,http,local/index}.ts` | `passwordReset: false` en los valores de reserva y en local |
| web | `src/i18n/locales/{es,en}.json` | `auth.forgot` y `auth.reset` |
| docs | `docs/self-hosting.md`, `docs/api.md`, `docs/mobile.md`, `CHANGELOG.md` | Ver T18 |

```ts
// password-reset/service.ts
export interface PasswordReset {
  /** Decide si se envía y lanza el envío sin esperarlo. No lanza errores. */
  send(user: { id: string; email: string }, token: string): void;
  /** Anula los enlaces pendientes de la cuenta. */
  revoke(userId: string): void;
}
export function createPasswordReset(deps: {
  db: Db; mailer: Mailer | null; baseUrl: string; log: Pick<FastifyBaseLogger, 'error'>;
}): PasswordReset | null;               // null sin mailer
export const RESET_TOKEN_SECONDS = 3600;
export const MAX_LIVE_LINKS = 3;

// auth.ts
createAuth(db, config, oidc = null, passwordReset: PasswordReset | null = null)

// features/auth/password-reset.ts
export function resetTokenFrom(hash: string): string | null;
export function forgotPasswordErrorKey(error: { status: number }): …;
export function resetPasswordError(error: { status: number; code?: string }): { field: 'newPassword' | 'root' | 'link'; key: … };
```

**`send`, paso a paso** (todo síncrono hasta el envío, así que nada se cuela entre medias):

1. Lee `disabledAt`, si hay cuenta `credential` y cuántas filas vigentes tienen `value = user.id`, incluida la recién creada.
2. Si está desactivada, no tiene contraseña o hay más de 3, borra la fila nueva y termina. Así **cada fila vigente es un enlace enviado**, y los descartados no cuentan para el tope.
3. Si no, `void mailer.send(…)`. Si falla, borra la fila y registra `Password reset email could not be sent` con el error del `Mailer`, que solo lleva códigos.

La fila se busca por `sha256('reset-password:' + token)` en base64url, igual que la guarda BA (medido).

**Ojo con el hash:** no se puede conservar el prefijo en el valor guardado (`reset-password:<hash>`). BA, si no encuentra el hash, busca el identificador en claro (leído), y quien leyera la base podría usar el hash como token. Con `'hashed'` se rechaza (medido); T7 lo fija.

## Contrato HTTP

| Ruta | Respuestas |
|---|---|
| `POST /api/auth/request-password-reset` `{ email }` | 200 `{ status: true, message }` siempre igual · 400 correo mal formado · 403 `redirectTo` ajeno o token de API · 404 sin SMTP · 429 |
| `POST /api/auth/reset-password` `{ token, newPassword }` | 200 `{ status: true }` · 400 `INVALID_TOKEN`, `USER_NOT_FOUND`, `PASSWORD_TOO_SHORT` o `PASSWORD_TOO_LONG` · 403 token de API · 404 sin SMTP · 429 |
| `GET /api/auth/reset-password/:token` | 404 siempre |
| `GET /api/public/auth-config` | Añade `passwordReset` |

## Correo

Texto plano. **No incluye el nombre de la cuenta:** cualquiera puede registrarse con el correo de otra persona y elegir ese texto.

| | es | en |
|---|---|---|
| Asunto | Ikrive: restablece tu contraseña | Ikrive: reset your password |
| Cuerpo | Alguien ha pedido restablecer la contraseña de tu cuenta de Ikrive. Para elegir una nueva, abre este enlace: | Someone asked to reset the password of your Ikrive account. To choose a new one, open this link: |
| Tras el enlace | Caduca en 1 hora y solo se puede usar una vez. Al cambiar la contraseña se cierra la sesión en todos tus dispositivos. Los tokens de API siguen funcionando: revísalos en Ajustes si crees que alguien ha entrado en tu cuenta. | It expires in 1 hour and works only once. Changing the password signs you out on all your devices. API tokens keep working: review them in Settings if you think someone got into your account. |
| Cierre | Si no lo has pedido tú, ignora este correo: tu contraseña no cambia. | If it was not you, ignore this email: your password stays the same. |

## UI

Las dos páginas usan `AuthLayout`, `FormField`, `Input` y `Button`, como login y registro; móvil y modo oscuro salen de ahí. Al enviar, el botón se desactiva. `authClient` se llama dentro de un `try/catch` para los fallos de red.

- **Login:** enlace a `/forgot-password` entre la contraseña y el botón. Aparece al llegar la configuración, sin bloquear el formulario.
- **`/forgot-password`:** `requireServer()` y, con sesión, a Inicio, como el login. Tras el 200, el aviso (`role="status"`) sustituye al formulario. Siempre hay un enlace «Volver a iniciar sesión».
- **`/reset-password`:** `requireServer()`, pero **no** redirige si hay sesión: el enlace puede abrirse en un navegador que aún la tenga. Lee el token una vez y limpia la URL con `replace`, como `/app-login`. Pide la contraseña nueva y su repetición (`autoComplete="new-password"`).
- Al completarse: vacía la caché de consultas, toast y `/login`. Si el navegador tenía la sesión de **otra** cuenta, el login lleva a Inicio con ella.
- Recargar tras limpiar la URL pierde el token: se muestra «enlace no válido» y basta con abrir de nuevo el del correo, que no se ha gastado.

| Texto | es | en |
|---|---|---|
| Enlace del login | He olvidado mi contraseña | I forgot my password |
| Aviso tras pedirlo | Si hay una cuenta con contraseña para ese correo, recibirás un enlace para elegir una nueva. Caduca en 1 hora. Si no llega, mira en spam. Puedes tener hasta 3 enlaces a la vez. | If there is an account with a password for that email, you will receive a link to choose a new one. It expires in 1 hour. If it does not arrive, check your spam folder. You can have up to 3 links at a time. |
| 404 | Este servidor no puede enviar correos. Pide ayuda a su administrador. | This server cannot send emails. Ask its administrator for help. |
| 429 | Demasiados intentos. Espera un minuto y vuelve a probar. | Too many attempts. Wait a minute and try again. |
| Enlace no válido | El enlace no es válido o ha caducado. Pide uno nuevo. | The link is not valid or has expired. Request a new one. |
| Éxito | Contraseña cambiada. Inicia sesión con la nueva. | Password changed. Sign in with the new one. |
| Otro error | No se ha podido completar. Vuelve a intentarlo. | Something went wrong. Try again. |

Los límites de longitud y «no coinciden» reutilizan `settings.password.invalidNew` y `settings.password.mismatch`.

## Alternativas descartadas

- **Usar la `url` de BA** (`/api/auth/reset-password/<token>?callbackURL=…`): deja el token en el log de Ikrive y en el del proxy, y luego en la query de la SPA.
- **`backgroundTasks.handler` de BA** para no esperar el correo: es global y cambiaría otros flujos. Basta con no devolver la promesa del envío.
- **Responder al momento y procesar la petición después:** iguala también los tiempos, pero hay que repetir la validación de BA y llamar al endpoint desde su propio hook.
- **Ruta propia `/api/password-reset`:** duplicaría token, consumo atómico, hash y límites.
- **Comprobar la cuenta desactivada solo al restablecer:** el enlace volvería a valer al reactivarla.
- **Abrir el enlace en la app:** exige App Links con el dominio de cada servidor. En el navegador funciona igual.

## Riesgos

- **`BASE_URL` mal puesta** (por ejemplo, el `localhost` por defecto): el enlace no abre desde otro equipo. Igual que los demás enlaces; se documenta.
- **Correo no verificado:** quien se registró con una dirección que no es suya, o con una errata, no puede recuperar la cuenta, y el dueño del buzón sí puede tomarla.
- **Ventana al desactivar:** si el admin desactiva la cuenta mientras se calcula el hash de la contraseña nueva (decenas de ms), el cambio se guarda. La cuenta sigue sin poder entrar mientras esté desactivada.
- **No es una transacción:** BA cambia la contraseña, anula los enlaces y después borra las sesiones. Un fallo entre medias respondería 500 con la contraseña cambiada y sesiones abiertas. Igual que en #135; se acepta.
- **Respuesta perdida:** el cambio se aplica pero la web muestra un error, y al reintentar dice que el enlace no es válido. La contraseña nueva ya funciona.
- **El admin no ve los fallos de SMTP en la web**, solo en el log. Puede comprobar el servidor con el botón «Probar» de un canal de correo.
- **Cambiar la contraseña desde Ajustes no anula un enlace pendiente:** dura 1 hora como mucho y solo lo tiene el buzón de la cuenta.
- **Token en una URL escrita a mano** (`POST /reset-password?token=…`, que BA acepta): Fastify registraría esa URL. Ningún enlace ni pantalla de Ikrive lo hace.
- **Actualizar BA** podría cambiar el hash o los códigos: lo detectan T5 y T7.

## Fuera de alcance

Verificar correos, avisar de un cambio de contraseña, que el admin genere enlaces, crear contraseña en cuentas solo OIDC, 2FA, HTML, reintentos y cerrar la enumeración del registro.
