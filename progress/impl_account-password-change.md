# impl: account-password-change (#135)

T1–T17 hechas. Ningún requirement cambia. Sin commits.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/shared/src/schemas/auth.ts` | `PASSWORD_MIN_LENGTH` (8) y `PASSWORD_MAX_LENGTH` (128) |
| `apps/api/src/auth.ts` | `minPasswordLength` y `maxPasswordLength` con esas constantes |
| `apps/api/test/change-password.test.ts` | Nuevo, 6 tests |
| `apps/web/src/features/account/form.ts`, `form.test.ts` | Nuevos: esquema del formulario y `changePasswordError()` |
| `apps/web/src/features/account/queries.ts`, `queries.test.tsx` | Nuevos: `hasPasswordQuery` |
| `apps/web/src/features/account/change-password-section.tsx`, `.test.tsx` | Nuevos: la tarjeta |
| `apps/web/src/lib/data-source/{types,http,local/index}.ts`, `lib/query-keys.ts` | `account.hasPassword()` y su clave; en local, 501 |
| `apps/web/src/lib/data-source/local/local-data-source.test.ts` | `account.hasPassword()` en la lista de operaciones con 501 |
| `apps/web/src/routes/_app/settings.tsx` | La tarjeta tras «Preferencias», salvo en modo local |
| `apps/web/src/routes/register.tsx` | Límites de `shared` (añade el máximo) |
| `apps/web/src/features/auth/register-page.test.tsx` | Nuevo |
| `apps/web/src/i18n/locales/{es,en}.json`, `i18n/locales.test.ts` | Bloque `settings.password` y su test |
| `test/render-app.tsx`, `settings-page`, `use-user-locale`, `local-reminders-refresh`, `vehicle-save-errors` (`apps/web/src`) | Declaran `GET /auth/list-accounts` |
| `apps/web/src/features/oidc/account-link-section.test.tsx` | Dos aserciones pasan de 0 a 1 petición (T8) |
| `apps/web/src/features/mobile/local-mode.test.tsx` | «Contraseña» entre los títulos ausentes |
| `e2e/tests/change-password.spec.ts` | Nuevo |
| `CHANGELOG.md`, `docs/api.md` | Novedad; el cambio no revoca los tokens |

## Trazabilidad

Abreviaturas: **API** = `apps/api/test/change-password.test.ts`; **UI** = `apps/web/src/features/account/change-password-section.test.tsx`; **form** = `features/account/form.test.ts`; **E2E** = `e2e/tests/change-password.spec.ts`.

| R | Test |
|---|---|
| R1 | API › `rejects a new password out of the limits…` (8 y 128), `with the cookie…`, `with the app token…`; E2E |
| R2 | `apps/api/test/wrong-password.test.ts` › `changes neither the password nor the sessions: *` (sin cambios) |
| R3, R4 | API › `rejects a new password out of the limits and changes nothing` |
| R5 | API › `with the cookie: closes the other sessions and keeps this one`, `with the app token: closes the other sessions and returns a new token`; E2E |
| R6 | API › `with the cookie: …`; E2E |
| R7 | API › `with the app token: …` |
| R8 | API › `limits the attempts per IP in production` |
| R9 | `apps/api/test/api-tokens.test.ts` › `forbids account routes` (sin cambios) |
| R10 | API › `rejects an account that only signs in with OIDC` |
| R11 | API › `keeps the API tokens` |
| R12 | UI › `shows the card to an account with a password: *`; `features/account/queries.test.tsx` |
| R13 | UI › `hides the card until it knows whether the account has a password` (cargando), `hides the card: *` (solo OIDC y error); `features/account/queries.test.tsx` |
| R14 | `features/mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` (su `afterEach` exige 0 peticiones); `local-data-source.test.ts` › `rejects unsupported operations with 501` |
| R15, R16 | UI › `sends the change, confirms it and empties the form`; R16 también en E2E |
| R17 | UI › `in the app, keeps the new token and sends it from then on` |
| R18, R19 | UI › `shows the error in its field without sending it: *`; form › `changePasswordSchema` |
| R20 | UI › `shows a wrong current password in its field`; form › `changePasswordError` |
| R21, R22 | UI › `shows a translated error: *`; form › `changePasswordError` |
| R23 | `features/auth/register-page.test.tsx`; form › `checks the length of the new password: *`; API › `rejects a new password out of the limits…` |
| R24 | `apps/web/src/i18n/locales.test.ts` › `has the change password texts in both languages` |

## Órdenes ejecutadas

| Orden | Resultado |
|---|---|
| `vitest run --maxWorkers=4` en `apps/api`: `change-password`, `wrong-password`, `api-tokens` | 3 ficheros, 39 tests, en verde |
| `tsc --noEmit` en `apps/web` y después en `apps/api` | Sin errores |
| `vitest run --maxWorkers=4` en `apps/web`: los ficheros afectados y `lib/data-source` | 24 ficheros, 242 tests, en verde |
| `pnpm_config_workspace_concurrency=1 pnpm build` | Código 0 |
| `pnpm --filter @ikrive/e2e test:e2e tests/change-password.spec.ts --workers=1` | 2 passed (`setup` y el nuevo), 7,8 s |
| `VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full` | Código 0. Lint y typecheck en verde. Tests: 45 (`apps/mobile`), 6, 387, 3, 961 (API) y 1206 (web); 0 fallos |

Tras la revisión (`progress/review_account-password-change.md`, hallazgo 1), de una en una:

| Orden | Resultado |
|---|---|
| `pnpm lint` | Sin errores |
| `tsc --noEmit` en `apps/web` | Sin errores |
| `vitest run --maxWorkers=4` de `change-password-section.test.tsx` | 14 tests, en verde |
| El mismo fichero en una copia del scratchpad, sin mutar | 14 tests, en verde |
| El mismo fichero en la copia, con la tarjeta visible mientras carga (`if (!hasPassword && !isPending) return null`) | Falla solo el test nuevo (1 de 14), en la aserción de que la tarjeta no está |

El arnés completo de la tabla anterior es previo a este test; lo repite el leader. El código de producción no ha cambiado.

**La variable `npm_config_workspace_concurrency` no sirve con pnpm 11.21.0.** Comprobado con una orden ligera: con ella los paquetes siguen solapándose; con `pnpm_config_workspace_concurrency=1` van de uno en uno. Se ha usado la segunda. Vitest 5.0.4 sí lee `VITEST_MAX_WORKERS` (comprobado en su código).

## Capturas (T16)

En `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/` (temporal, un reinicio puede borrarlas):

- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/dark-clean.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/dark-validation.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/dark-wrong-current.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/light-clean.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/light-validation.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/light-wrong-current.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-clean.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-dark-clean.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-dark-validation.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-dark-wrong-current.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-validation.png`
- `/tmp/claude-1000/s/467286905342/scratchpad/account-password-UOBEYY/shots/mobile-wrong-current.png`

`clean` = sin errores; `validation` = los tres errores del formulario; `wrong-current` = respuesta real de la API con la actual incorrecta. Revisadas a ojo: `light-clean`, `light-validation`, `dark-wrong-current`, `mobile-validation` y `mobile-dark-wrong-current`. En las 12 se comprobó por script que no hay desborde horizontal.

## Desviaciones

Ninguna afecta a un requirement.

- El texto de `PASSWORD_TOO_SHORT`/`PASSWORD_TOO_LONG` usa `{{min}}` y `{{max}}` con las constantes de `shared`, en vez de 8 y 128 escritos en el JSON. El usuario lee el texto de `design.md`.
- Las capturas se hicieron con el build de producción y un servidor propio en el puerto 3177, no con `pnpm dev`: el 5173 lo ocupaba un proceso ajeno, que no se ha tocado.

## Sin verificar

- La app de Android en un dispositivo: el modo servidor está probado en jsdom y con la API, no en un teléfono.
- El aspecto del error general (429, 500 o red): su texto está probado, pero no hay captura.
