# impl: password-reset-email (#125)

T1–T20 hechas. Sin migración, sin dependencias nuevas y sin commits.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/shared/src/schemas/auth.ts` | `passwordReset` en `authConfigSchema`, `false` por defecto |
| `apps/api/src/password-reset/service.ts` | Nuevo: a quién se envía, tope de 3 enlaces, envío sin espera y anulación |
| `apps/api/src/password-reset/messages.ts` | Nuevo: asunto y texto en es y en |
| `apps/api/src/auth.ts` | Opciones de Better Auth, rutas cerradas, hash del identificador y límites por IP |
| `apps/api/src/plugins/auth.ts` | Mínimo de 300 ms en la petición |
| `apps/api/src/app.ts`, `modules/auth-config/routes.ts` | Un solo `mailer` compartido y `passwordReset` |
| `apps/api/src/modules/admin-users/repository.ts` | `disable()` borra los enlaces de la cuenta |
| `apps/web/src/features/auth/password-reset.ts` | Nuevo: esquemas, lectura del fragmento y errores |
| `apps/web/src/features/auth/forgot-password-link.tsx` | Nuevo: enlace del login |
| `apps/web/src/routes/{login,forgot-password,reset-password}.tsx` | Enlace y las dos páginas nuevas. `routeTree.gen.ts` lo genera el plugin |
| `apps/web/src/lib/data-source/{types,http,local/index}.ts` | `passwordReset: false` de reserva y en local |
| `apps/web/src/features/{oidc/queries,mobile/require-server}.ts` | Solo comentarios |
| `apps/web/src/i18n/locales/{es,en}.json` | `auth.forgot` y `auth.reset` |
| `apps/api/test/{fake-smtp,smtp-server}.ts` | El servidor SMTP falso pasa a `fake-smtp.ts`, sin Vitest y con puerto opcional |
| `e2e/{server.mjs,server-config.ts}`, `e2e/tests/password-reset.spec.ts` | `SMTP_*` hacia `E2E_SMTP_PORT` (3101) y el E2E nuevo |
| `docs/{self-hosting,api,mobile}.md`, `CHANGELOG.md` | Documentación |

## Trazabilidad

**API** = `apps/api/test/password-reset.test.ts`; **rutas** = `apps/api/test/disabled-paths.test.ts`; **config** = `apps/api/test/auth-config.test.ts`; **login**, **pedir** y **restablecer** = `login-page.test.tsx`, `forgot-password-page.test.tsx` y `reset-password-page.test.tsx`, y **lógica** = `password-reset.test.ts`, los cuatro en `apps/web/src/features/auth/`; **E2E** = `e2e/tests/password-reset.spec.ts`.

| R | Test |
|---|---|
| R1, R3 | rutas › `closes exactly these paths` (4 modos, con y sin SMTP y OIDC) |
| R2 | config › `announces the password reset only with SMTP` |
| R4 | API › `sends a single-use link and only the new password signs in`; E2E |
| R5 | API › `answers the same whether the account exists or not`, `logs a failed send and drops the link` |
| R6 | API › `answers the same whether…` (300 ms o más), `answers before a silent SMTP server does` |
| R7 | API › `logs a failed send and drops the link` |
| R8 | API › `sends nothing to a disabled account` |
| R9 | API › `sends nothing to an account that only signs in with OIDC` |
| R10 | API › `sends up to 3 live links` |
| R11 | API › `ignores the host and rejects a foreign redirectTo`, `writes in the language of the account and links to BASE_URL`; E2E |
| R12 | `apps/api/src/password-reset/messages.test.ts` › `has the link, the expiry and what to do if it was not asked for`; API › `writes in the language of the account…` |
| R13, R22 | API › `limits both routes per IP in production` |
| R14 | API › `sends a single-use link and only the new password signs in`; E2E |
| R15 | API › `sends a single-use link…` (inexistente, gastado y dos usos a la vez), `rejects an expired link` |
| R16 | API › `keeps the link after a password out of the limits` |
| R17, R18, R23 | API › `closes every session and the other links, and keeps the API tokens`; R17 también en el E2E |
| R19 | API › `disabling the account drops its links` |
| R20 | API › `stores only a hash, which is not a valid token` |
| R21 | API › `never logs the token` |
| R24 | API › `rejects an API token` |
| R25 | login › `links to the reset when the server offers it` (web y app con servidor); E2E |
| R26 | login › `hides the link` (3 casos), `hides the link while the configuration loads`; `apps/web/src/features/oidc/queries.test.tsx` › `reads the auth config` |
| R27 | pedir › `sends the email and shows the notice that does not tell whether the account exists`; E2E |
| R28 | pedir › `shows a translated error` (404 y 429), `shows an unexpected error in English`, `shows an error when the network fails`; lógica › `forgotPasswordErrorKey` |
| R29 | restablecer › `takes the token out of the URL and sends nothing until the password is saved`; E2E |
| R30 | restablecer › `saves the password and goes to the login, also with an old session in the cache`; E2E |
| R31 | restablecer › `says that the link is not valid` (5 casos); lógica › `resetTokenFrom`, `resetPasswordError` |
| R32 | restablecer › `shows the error in its field without sending it`; lógica › `resetPasswordSchema` |
| R33 | restablecer › `keeps the form after another error` (429, 500 y red); lógica › `resetPasswordError` |
| R34 | `apps/web/src/features/mobile/local-mode.test.tsx` › `there is no account to sign in to or recover` (3 rutas) |
| R35 | `apps/web/src/i18n/locales.test.ts` › `has the password reset texts in both languages`; `messages.test.ts` |

## Qué se ha ejecutado

Todo en serie, sin dos ejecuciones pesadas a la vez.

- **Harness completo**, una vez y en verde, con `VITEST_MAX_WORKERS=4` y concurrencia 1 de pnpm: lint, typecheck y tests. API: 66 ficheros y 1009 tests. Web: 148 y 1276. Shared: 47 y 389.
  - Comprobado antes: pnpm 11.21.0 lee `pnpm_config_workspace_concurrency` e ignora `npm_config_workspace_concurrency`; Vitest 5.0.4 lee `VITEST_MAX_WORKERS`.
- **`pnpm build`**, una vez, con concurrencia 1: correcto.
- **E2E:** solo `password-reset.spec.ts` y su `setup`, con `--workers=1`: 2 de 2.
- **Durante el desarrollo:** solo los ficheros afectados, con `--maxWorkers=4`. Falló un test mío que usaba un `BASE_URL` con ruta: Ikrive ya respondía 404 al registro con esa configuración. Ahora prueba un `BASE_URL` con barra final.
- **Peticiones simultáneas:** en un test temporal, ya borrado, de 1 a 6 a la vez para la misma cuenta y una sola pasada por caso. Llegaron 1, 2, 3, 3, 3 y 3 correos.

## Revisión visual

36 capturas en `/tmp/claude-1000/s/459387931481/scratchpad/reset-RPo6LG/shots/`: 9 estados de las tres páginas en escritorio y móvil, en claro y oscuro. Resumen en `m-light.png`, `m-dark.png`, `m-mobile.png` y `m-mobile-dark.png`, en la carpeta superior. Es un directorio temporal: puede desaparecer al reiniciar. Ninguna tiene desbordamiento horizontal.

Usé el build de producción con `e2e/server.mjs` y una base temporal, en lugar de `pnpm dev`, para no tocar los datos de desarrollo.

## Desviaciones y detalles

- **Otro enlace en la misma pestaña:** el diseño dice que `/reset-password` lee el token una vez. También lo lee si cambia el fragmento con la página abierta; si no, seguiría diciendo «enlace no válido». Test: `takes the token of another link opened in the same tab`.
- **Textos que el diseño no fijaba:** títulos, subtítulos y botones de las dos páginas, y «Pedir un enlace nuevo».
- **300 ms:** se aplican a todo lo que responde Better Auth, incluidos 400, 404 y 429. El 403 de un token `ikv_…` sale antes, sin mirar la cuenta.
- **`.env.example` sin tocar:** no está en el diseño. Su comentario sobre SMTP solo habla de los canales de notificación.

## Sin comprobar

- Un servidor SMTP real y un cliente de correo real: todo va contra el servidor falso, sin cifrado.
- La app en un dispositivo Android: el caso «app con servidor» se prueba en jsdom.
- El resto de la suite E2E con `SMTP_*` ahora definidas en `e2e/server.mjs`. La CI del PR la ejecuta.
- La imagen Docker, que `tasks.md` deja para la CI.
- El aviso de contraseña cambiada no está en las capturas; el E2E comprueba que se ve.
