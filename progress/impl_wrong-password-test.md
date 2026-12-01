# impl: wrong-password-test (#104)

Solo tests. No aparece ningún fallo de producción que haga fallar un test; hay una observación al final.

## Cambios

- `apps/api/test/wrong-password.test.ts` (nuevo, 13 tests). Nada más: ni código de producción ni helpers.

Reutiliza `authRows` de `test/oidc-provider.ts` (filas completas de `user`, `account` y `session`) para comparar antes y después.

## Acceptance → test

Todos en `apps/api/test/wrong-password.test.ts`.

| Acceptance | Test |
|---|---|
| 1. Login incorrecto: 401, sin cookie, sin `set-auth-token`, sin filas nuevas en `session` | `sign-in with a wrong password › is rejected and starts no session: *` (4 casos) |
| 2. Después, la correcta inicia sesión | `sign-in with a wrong password › does not prevent signing in afterwards with the right one` (cookie y bearer válidos en `/api/me`) |
| 3. La mutación hace fallar el primero | Sección «Mutaciones» |
| 4. Los demás endpoints | `change of password with a wrong current one › …` (4) y `verification of a wrong password › …` (4); tabla de endpoints |
| 5. `pnpm harness --full` | Sección final |

Contraseñas incorrectas: otra distinta, otras mayúsculas, solo el principio, y la correcta con algo detrás.

Por qué falla solo por la contraseña: cada test hace también **la misma petición** (email, origin, sesión) con la contraseña correcta y exige 200, antes o después de la incorrecta según el test. Eso descarta email inexistente, cuenta desactivada, origin y rate limit (además, desactivado fuera de `production`). Se afirma también el `code` de Better Auth.

Excepción: en el login, Better Auth responde el mismo `INVALID_EMAIL_OR_PASSWORD` para email inexistente y contraseña incorrecta; lo que los distingue es el control positivo.

## Qué `verify` se ejecuta en los tests

`auth.ts` no configura `emailAndPassword.password`, así que `create-context.mjs:184` usa el `verifyPassword` de `@better-auth/utils` (scrypt de `node:crypto`). `test/setup.ts` (#102) solo sustituye `crypto.scrypt` para bajar `N` a 16: la comparación sigue siendo la real de Better Auth. La mutación se aplica por tanto en `auth.ts`, en `emailAndPassword.password.verify`.

## Endpoints que verifican contraseña

Better Auth instalado: 1.7.7 (better-call 1.4.0). Dos comprobaciones:

1. **Estática:** llamadas a `password.verify`, `validatePassword` y `checkPassword` en `better-auth/dist` y `@better-auth/*/dist`.
2. **Dinámica** (test temporal, ya borrado): por cada endpoint de `auth.api` con ruta, petición con sesión y contraseña incorrecta a `auth.handler` con un spy en `$context.password.verify`, y la misma ruta por HTTP a la app completa; con y sin OIDC. Solo `/sign-in/email`, `/change-password` y `/verify-password` llamaron a `verify`, igual en las dos configuraciones. Es una sola petición por endpoint (un cuerpo genérico, y muchas rutas responden 400 por validación): no prueba por sí sola que los demás no verifiquen; eso lo da la estática.

| Dónde se verifica | Endpoint | Accesible por HTTP | Test |
|---|---|---|---|
| `api/routes/sign-in.mjs:332` | `POST /sign-in/email` | Sí | Sí |
| `api/routes/update-user.mjs:168` | `POST /change-password` | Sí | Sí: 400, contraseña y sesiones intactas (con `revokeOtherSessions`), la nueva no entra y la antigua sí |
| `api/routes/password.mjs:197` (`validatePassword`) | `POST /verify-password` | **Sí**, aunque declara `scope: 'server'`: better-call solo excluye `SERVER_ONLY` y endpoints sin ruta | Sí: 400, sin filas cambiadas |
| `api/routes/update-user.mjs:287` | `POST /delete-user` | Enrutado, pero responde 404 antes de verificar: `user.deleteUser.enabled` no está activado | No aplica |
| `plugins/two-factor/*`, `plugins/username`, `plugins/phone-number` | los suyos | No: plugins no configurados (solo `bearer` y `oidcPlugin`) | No aplica |
| `utils/password.mjs` | — | Son `validatePassword` y `checkPassword`; `checkPassword` solo lo usa `two-factor` | No aplica |

- Plugins configurados: `bearer` no define endpoints; `oidcPlugin` define `/oidc/login` y `/oidc/complete`, que no verifican contraseña.
- `setPassword` (sin ruta, `SERVER_ONLY`), `sign-up/email` y `reset-password` solo hacen `hash`, no `verify`.
- **Rutas propias de la API:** ninguna. `apps/api/src` no llama a `$context`, a `verifyPassword` ni a otro `auth.api` que `getSession` (grep); lo único con «password» es la opción de Better Auth y las credenciales en URLs.

## Mutaciones

Aplicadas en `apps/api/src`, revertidas después de cada una. Al terminar: `git diff -- apps packages docker` da 0 líneas y `cmp` con la copia original coincide. No se ha tocado `node_modules` (pnpm usa hardlinks a su almacén): las mutaciones por endpoint usan un `hooks.before` temporal que sustituye `verify` solo en esa ruta.

La global se ejecutó con toda la suite de la API; las demás, solo con el fichero nuevo.

| Mutación | Resultado | Aserción |
|---|---|---|
| `verify: async () => true` (toda la suite) | **13 fallan, 682 pasan**; los 13 son los del fichero nuevo, ningún otro test la detecta | login `expected 200 to be 401` (`:61`, `:72`); cambio y verificación `expected 200 to be 400` (`:107`, `:129`) |
| Solo en `/sign-in/email` | 9 fallan: los 5 de login y los 4 de cambio | `:61`, `:72` y `:109` (`expected 200 to be 401`: comprueba con un login que la nueva no entra) |
| Solo en `/change-password` | 4 fallan: los de cambio | `:107` `expected 200 to be 400` |
| Solo en `/verify-password` | 4 fallan: los de verificación | `:129` `expected 200 to be 400` |
| `verify: true` y el puente disfraza el éxito de 401/400, sin cookie ni token | 9 fallan: login y cambio, por las **filas** | `:67`, `:108` (`authRows` distinto), `:73` (2 sesiones en vez de 1) |
| `set-cookie` añadido a las respuestas de error | 12 fallan | `expected 'x=y' to be undefined` (`:66`, `:107`, `:129`) |
| `set-auth-token` añadido a las respuestas de error | 12 fallan | ídem |
| `verify` que pasa la contraseña a minúsculas | 3 fallan: «in another case» | `:61`, `:107`, `:129` |
| `verify` = la correcta empieza por la recibida (sin mirar el hash) | 6 fallan: «only its beginning» en los tres y los otros 3 de cambio | los 3 de cambio, en `:113`: la nueva ya no entra |
| `verify` = la recibida empieza por la correcta (sin mirar el hash) | 6 fallan: «with something after it» en los tres y los otros 3 de cambio | ídem |

Salida de la global:

```
 FAIL  test/wrong-password.test.ts > sign-in with a wrong password > is rejected and starts no session: another one
 (… los otros tres casos)
AssertionError: expected 200 to be 401 // Object.is equality
 ❯ test/wrong-password.test.ts:61:33
 Test Files  1 failed | 48 passed (49)
      Tests  13 failed | 682 passed (695)
```

Límites:

- Con la mutación global fallan los tests por el estado HTTP, antes de llegar a las filas; que las aserciones de filas detectan algo lo demuestra la mutación «disfrazada».
- En `/verify-password` la aserción de filas no la ha ejercitado ninguna mutación: el endpoint no escribe nada.
- El test del acceptance 2 falla con la global en su primer paso (el 401 previo), no por el login posterior. Ninguna mutación ha roto solo el login correcto tras un fallo (p. ej. un bloqueo de cuenta).

## `pnpm harness --full`

Verde (exit 0): `[OK] pnpm test`, `[OK] Arnés en verde`. shared 328, db 3, api 695 (49 ficheros), web 880, e2e (unitarios) 6; `apps/mobile`, en verde. No se han ejecutado los E2E de Playwright (solo tests de API).

## Desviaciones

- `/verify-password` no estaba en el ejemplo del acceptance: se ha añadido porque es accesible.
- La bitácora de `progress/current.md` no se ha tocado, por indicación del leader.

## Observación (no cambiada, decide el humano)

El límite estricto de Better Auth (3 peticiones cada 10 s) solo cubre `/sign-in*`, `/sign-up*`, `/change-password*` y `/change-email*` (`api/rate-limiter/index.mjs:308`). `/verify-password` queda con el general (por defecto, 100 cada 10 s): quien tenga una sesión puede probar contraseñas más deprisa que por `/change-password`. Leído en el código, no medido. La app no usa ese endpoint; cerrarlo sería una línea en `disabledPaths`, que es código de producción y va en otra feature.
