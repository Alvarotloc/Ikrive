# Tasks — password-reset-email

> Vitest: una sola ejecución a la vez y `--maxWorkers=4` como máximo.
> Tests de API: `startSmtpServer` (`test/smtp-server.ts`) y `vi.waitFor` para el correo, que sale después de la respuesta. Cada petición tarda 300 ms: lanza a la vez las que no dependan entre sí.

## API

- [ ] T1 — `passwordReset` en `authConfigSchema` (`packages/shared/src/schemas/auth.ts`) y en `modules/auth-config/routes.ts`. En `apps/api/test/auth-config.test.ts`, actualizar los `toEqual` y añadir `announces the password reset only with SMTP`. Cubre: R2.
- [ ] T2 — `apps/api/src/password-reset/messages.ts` con `messages.test.ts` al lado: asunto y texto en es y en, con el enlace, la caducidad y el «si no lo has pedido tú». Cubre: R12, R35.
- [ ] T3 — `apps/api/src/password-reset/service.ts`; opciones de BA, rutas cerradas y límites en `src/auth.ts`; `mailer` compartido en `src/app.ts`. Cubre: R1, R3, R4, R7, R8, R9, R10, R11, R13, R14, R15, R17, R18, R20, R22.
- [ ] T4 — Mínimo de 300 ms en la petición (`src/plugins/auth.ts`) y borrado de los enlaces en `disable()` (`modules/admin-users/repository.ts`). Cubre: R6, R19.
- [ ] T5 — `apps/api/test/password-reset.test.ts` (nuevo), test `sends a single-use link and only the new password signs in`: destinatario, enlace exacto con `BASE_URL`, token gastado → 400 `INVALID_TOKEN`, contraseña antigua → 401; dos usos a la vez → un 200 y un 400. Y `keeps the link after a password out of the limits`: 7 y 129 → 400 y el token sigue valiendo. Cubre: R4, R11, R14, R15, R16.
- [ ] T6 — Mismo fichero, `rejects an expired link` (adelantando `expiresAt` en la fila) y `ignores the host and rejects a foreign redirectTo` (`Host` y `X-Forwarded-Host` falsos no cambian el enlace; `redirectTo` ajeno → 403 con y sin cuenta). Cubre: R11, R15.
- [ ] T7 — Mismo fichero, `stores only a hash, which is not a valid token`: ni el token ni `reset-password:` en `verification`; el valor guardado usado como token → 400. Y `never logs the token`: flujo completo con `logStream` y `console` capturados. Cubre: R20, R21.
- [ ] T8 — Mismo fichero, `answers the same whether the account exists or not`: cuenta activa, inexistente, desactivada, solo OIDC y con el tope alcanzado → mismo estado, cuerpo y cabeceras (salvo fecha), todas en 300 ms o más. Y `answers before a silent SMTP server does`: servidor `silent`, 200 con la conexión aún abierta. Cubre: R5, R6.
- [ ] T9 — Mismo fichero, `logs a failed send and drops the link`: rechazo en `RCPT` → 200, el log lleva el código sin dirección ni token, y no queda fila. Cubre: R5, R7.
- [ ] T10 — Mismo fichero, `sends nothing to a disabled account`, `sends nothing to an account that only signs in with OIDC` (sin correo ni fila) y `disabling the account drops its links` (400 desactivada y también tras reactivarla). Cubre: R8, R9, R19.
- [ ] T11 — Mismo fichero, `sends up to 3 live links`: el cuarto no se envía y los 3 anteriores siguen vigentes; al caducar uno, se envía otro. Cubre: R10.
- [ ] T12 — Mismo fichero, `closes every session and the other links, and keeps the API tokens`: cookie y token de la app → 401, sin `set-cookie` ni `set-auth-token`, sesión de otro usuario → 200, segundo enlace → 400, token `ikv_…` → 200. Y `rejects an API token` → 403 en las dos rutas. Cubre: R17, R18, R23, R24.
- [ ] T13 — Mismo fichero, `limits both routes per IP in production` (IP propias del test): 3 × 200 y 429; 10 × 400 y 429; otra IP no se ve afectada. En `disabled-paths.test.ts`, añadir a `CLOSED` las dos rutas y `/reset-password/:token`, y un modo con SMTP donde solo se cierra la última. Cubre: R1, R3, R13, R22.

## Web

- [ ] T14 — `passwordReset` en `lib/data-source/{types,http,local/index}.ts`, con `features/oidc/queries.test.tsx` actualizado (con y sin el campo, 404 → `false`); textos `auth.forgot` y `auth.reset` en `es.json` y `en.json`, y test `has the password reset texts in both languages` en `i18n/locales.test.ts`. Cubre: R26, R35.
- [ ] T15 — `features/auth/password-reset.ts` con `password-reset.test.ts`: fragmento con token, vacío y ajeno; límites 7/8/128/129 y repetición; cada código de error, 404, 429 y uno desconocido. Cubre: R28, R31, R32, R33.
- [ ] T16 — Enlace en `routes/login.tsx` y páginas `routes/forgot-password.tsx` y `routes/reset-password.tsx`. Tests con `renderApp`: en `login-page.test.tsx`, visible con `passwordReset` en la web y en la app con servidor, y oculto sin él o si falla la configuración; `forgot-password-page.test.tsx` (nuevo) con el cuerpo enviado, el aviso, 404, 429, 500 en inglés y red; `reset-password-page.test.tsx` (nuevo) con la URL limpia y sin peticiones al abrir, éxito → login y toast, sin token, `INVALID_TOKEN`, `USER_NOT_FOUND`, errores de campo sin petición, 429 y red con el formulario intacto; en `features/mobile/local-mode.test.tsx`, las tres rutas llevan a Inicio sin peticiones. Cubre: R25, R26, R27, R28, R29, R30, R31, R32, R33, R34.

## Cierre

- [ ] T17 — E2E `e2e/tests/password-reset.spec.ts`: usuario propio, desde el login hasta entrar con la contraseña nueva, con el enlace leído del correo; una sesión abierta en otro contexto acaba en el login. Para ello, separar de `apps/api/test/smtp-server.ts` el servidor sin Vitest (`fake-smtp.ts`, con puerto opcional), arrancarlo en el spec y pasar `SMTP_*` en `e2e/server.mjs` con `E2E_SMTP_PORT` (3101). Ejecutar solo ese fichero con `--workers=1`. Cubre: R4, R11, R14, R17, R25, R27, R29, R30.
- [ ] T18 — Docs: `docs/self-hosting.md` (qué activa SMTP, `BASE_URL`, tope y límites, dónde ver los fallos, cuentas solo OIDC, rutas sin sesión y `auth-config`), `docs/api.md` (restablecer no revoca los tokens), `docs/mobile.md` (el enlace se abre en el navegador) y `CHANGELOG.md`. Cubre: R2, R9, R10, R11, R23.
- [ ] T19 — Revisión visual del login, `/forgot-password` y `/reset-password` en claro, oscuro y móvil, con y sin errores; rutas de las capturas en `progress/impl_password-reset-email.md`. Cubre: R25, R27, R31.
- [ ] T20 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_password-reset-email.md`. Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, R13, R14, R15, R16, R17, R18, R19, R20, R21, R22, R23, R24, R25, R26, R27, R28, R29, R30, R31, R32, R33, R34, R35.

No hacen falta pruebas de carga. La imagen Docker no se construye en local: no cambian las dependencias y la CI del PR la comprueba.
