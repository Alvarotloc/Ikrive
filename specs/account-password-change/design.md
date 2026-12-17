# Design — account-password-change

Better Auth (BA) 1.7.7. «Medido» = comprobado con un script fuera del repo contra `buildApp` real.

**Resumen:** la API ya hace lo que pide el acceptance. Solo se fijan los límites de longitud en un sitio y se añaden tests. El trabajo está en la web: una tarjeta en Ajustes.

## Decisiones a validar (Gate 1)

| # | Decisión | Recomendación |
|---|---|---|
| 1 | **Tokens de API, feed iCal y enlaces públicos siguen funcionando** tras el cambio (es lo que pasa hoy; medido con un token). Quien hubiera entrado en la cuenta pudo crear un token y lo conservaría. | Mantenerlo: romper Home Assistant y los scripts en cada cambio rutinario sorprende más. La tarjeta lo avisa y los tokens se revocan en la misma página. |
| 2 | **Tercer campo «Repite la contraseña nueva».** No está en el acceptance. | Incluirlo: aún no hay recuperación por correo (#125) y el admin no puede fijar contraseñas, así que una errata deja al usuario fuera en cuanto pierda la sesión. Quitarlo elimina R19 y un campo. |
| 3 | **`revokeOtherSessions` lo envía el cliente.** Una petición hecha a mano sin él cambia la contraseña y no cierra nada. | Aceptarlo: exige sesión y contraseña actual, y nuestro único cliente siempre lo envía. Forzarlo pediría un hook de BA. |
| 4 | **Rate limit sin cambios:** 3 peticiones por ventana de 10 s, solo en producción (unas 18/min). Si ningún proxy envía `X-Forwarded-For`, BA no ve la IP y todos los clientes comparten el cupo (medido). Igual que el login hoy. | No tocarlo aquí. Si se quiere límite por IP sin proxy, feature aparte que cubra también el login. |
| 5 | **Una cuenta solo OIDC no puede crearse una contraseña**, y repetir la actual como nueva se acepta (200). | Dejarlo así; el acceptance no pide otra cosa. |
| 6 | **Un E2E nuevo** (T14). Necesita `pnpm build` y Chromium. | Ejecutar solo ese fichero y su `setup`, con `--workers=1`. No hay pruebas de estrés ni tandas en paralelo. |

## Cómo funciona hoy `/change-password`

Se usa el endpoint de BA tal cual, sin ruta propia. Con `revokeOtherSessions: true`, BA guarda el hash, **borra todas las sesiones, incluida la actual**, crea una nueva y la devuelve. Medido:

| Caso | Resultado |
|---|---|
| Con cookie | 200 y `set-cookie` nueva. Cookie anterior y token de la app: 401. Queda 1 sesión |
| Con token de la app (origen `https://localhost`) | 200 y `set-auth-token` nuevo, expuesto por CORS. Token anterior: 401 |
| Actual incorrecta | 400 `INVALID_PASSWORD` |
| Nueva de 7 / 129 caracteres | 400 `PASSWORD_TOO_SHORT` / `PASSWORD_TOO_LONG`, antes de mirar la actual. 128: 200 |
| Cuenta solo OIDC | 400 `CREDENTIAL_ACCOUNT_NOT_FOUND` |
| Token `ikv_…` | 403: lo rechaza el puente (`plugins/auth.ts`) antes de BA |
| Sin sesión | 401 |
| Cuarta petición seguida en producción | 429 `{ message }` sin `code`, con `X-Retry-After` |

- **Web:** el navegador sustituye la cookie solo.
- **App:** `authClient` ya guarda todo `set-auth-token` de una respuesta correcta en modo servidor (`lib/auth-client.ts`), y `apiFetch` lee el token en cada petición. No hace falta código nuevo si el cambio pasa por `authClient`.

## Cambios por capa

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `src/schemas/auth.ts` | `PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_LENGTH = 128` |
| api | `src/auth.ts` | `minPasswordLength` y `maxPasswordLength` con esas constantes (128 ya es el valor por defecto de BA; queda explícito) |
| web | `src/features/account/form.ts` | `changePasswordSchema` y `changePasswordError()` |
| web | `src/features/account/queries.ts` | `hasPasswordQuery` |
| web | `src/features/account/change-password-section.tsx` | `ChangePasswordSection` |
| web | `src/lib/data-source/{types,http,local/index}.ts`, `src/lib/query-keys.ts` | `account.hasPassword()` (en local, `reject`) y clave `hasPassword` |
| web | `src/routes/_app/settings.tsx` | `{!local && <ChangePasswordSection />}` tras «Preferencias» |
| web | `src/routes/register.tsx` | Límites de `shared` en lugar del `8` literal (añade el máximo) |
| web | `src/i18n/locales/{es,en}.json` | Bloque `settings.password` |
| docs | `CHANGELOG.md`, `docs/api.md` | Novedad; los tokens sobreviven al cambio |

Sin cambios de base de datos ni rutas nuevas.

```ts
// features/account/form.ts
export const changePasswordSchema: z.ZodType<{ currentPassword: string; newPassword: string; confirmPassword: string }>;
/** Campo (o el formulario entero) y clave i18n de un error de BA. */
export function changePasswordError(error: { status: number; code?: string }): {
  field: 'currentPassword' | 'newPassword' | 'root';
  key: 'settings.password.wrongCurrent' | 'settings.password.invalidNew'
    | 'settings.password.tooManyAttempts' | 'settings.password.error';
};
// DataSource
account: { hasPassword(): Promise<boolean> };
```

## Saber si la cuenta tiene contraseña

`GET /api/auth/list-accounts`, que Ajustes ya usa para OIDC: tiene contraseña si hay una cuenta con `providerId: 'credential'`. Se consulta siempre, aunque el servidor no tenga OIDC: pudo tenerlo antes, o el proveedor estar caído. Con OIDC en la web son dos peticiones a la misma ruta; se acepta para no cambiar `oidc.linked()`.

## UI

- Tarjeta con `Card`, `FormField`, `Input type="password"` y `Button`, como las demás de Ajustes. `autoComplete`: `current-password` y `new-password` (dos veces).
- Mientras carga o si falla la consulta no se pinta nada, como `AccountLinkSection`. Enviando: botón desactivado.
- El envío llama a `authClient.changePassword` desde el componente, como login y registro, dentro de un `try/catch` para los fallos de red.
- Longitud: mensajes `validation.*` que ya existen. La actual se valida con «obligatoria» y máximo 128, para que un `PASSWORD_TOO_LONG` del servidor solo pueda referirse a la nueva.

| Código | Dónde | es | en |
|---|---|---|---|
| `INVALID_PASSWORD` | Actual | La contraseña actual no es correcta. | The current password is wrong. |
| `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG` | Nueva | La contraseña debe tener entre 8 y 128 caracteres. | The password must be 8 to 128 characters long. |
| 429 | Formulario | Demasiados intentos. Espera unos segundos y vuelve a probar. | Too many attempts. Wait a few seconds and try again. |
| Resto y red | Formulario | No se ha podido cambiar la contraseña. Vuelve a intentarlo. | The password could not be changed. Try again. |

Otros textos (es / en):

- Título: «Contraseña» / «Password».
- Descripción: «Al cambiarla se cierra la sesión en tus demás dispositivos. Los tokens de API siguen funcionando: revócalos aparte si hace falta.» / «Changing it signs you out on your other devices. API tokens keep working: revoke them separately if needed.»
- Campos: «Contraseña actual», «Contraseña nueva», «Repite la contraseña nueva» / «Current password», «New password», «Repeat the new password».
- No coinciden: «Las contraseñas no coinciden.» / «The passwords do not match.»
- Botón: «Cambiar contraseña» / «Change password». Toast: «Contraseña cambiada» / «Password changed».

## Tests que ya existen

No se duplican: `wrong-password.test.ts` (R2, y que después solo entra la nueva), `disabled-paths.test.ts` (cambio con y sin OIDC) y `api-tokens.test.ts` › `forbids account routes` (R9). Todos siguen sin cambios.

La tarjeta añade una petición a Ajustes, y `mockApi` falla ante rutas no declaradas: hay que declarar `GET /auth/list-accounts` en los tests que abren `/settings` (T8).

## Alternativas descartadas

- **Ruta propia `/api/me/password`:** duplicaría la verificación, la sesión nueva y el rate limit de BA.
- **`hasPassword` en `GET /api/me`:** ahorra una petición, pero cambia un contrato público (OpenAPI, tokens de API, modo local) para un dato que solo usa Ajustes.
- **Cambio sin `revokeOtherSessions` y luego `/revoke-other-sessions`:** conserva la sesión actual, pero si falla la segunda petición las demás quedan abiertas.
- **Enviar el cambio por `DataSource`:** habría que repetir el guardado del token que ya hace `authClient`.

## Riesgos

- **Respuesta perdida:** si el cambio se aplica pero la respuesta no llega, ese dispositivo pierde la sesión y hay que entrar con la contraseña nueva. Poco probable; se acepta.
- **No es una transacción:** BA guarda la contraseña y después borra las sesiones. Un fallo entre medias respondería 500 con la contraseña ya cambiada. Recomendación: aceptarlo.
- **Los demás dispositivos** no reciben aviso: ven errores en sus peticiones hasta recargar, igual que hoy al desactivar una cuenta.
- **Actualizar BA** podría cambiar la sesión nueva o los códigos de error: lo detectan los tests de T3 y T4.

## Fuera de alcance

Recuperarla por correo (#125), que el admin la restablezca, crear contraseña en cuentas solo OIDC, listar sesiones, avisar por correo del cambio y cambiar el email. La captura de Ajustes del README (`pnpm screenshots`) se regenera en la release.
