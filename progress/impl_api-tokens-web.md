# Implementación — api-tokens-web (#117)

Rama `feat/api-tokens-web`. Sin commits (los hace el leader tras Gate 2). Solo web: no se toca `apps/api`, `packages/shared` ni `packages/db`.

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `apps/web/src/lib/data-source/types.ts` | `apiTokens: { list, create, revoke }` con `ApiToken`, `ApiTokenSecret` y `CreateApiToken` de `@ikrive/shared`. |
| `apps/web/src/lib/data-source/http.ts` | `API_TOKENS_PATH = '/me/api-tokens'`; `GET`, `POST` y `DELETE ${API_TOKENS_PATH}/${id}`. |
| `apps/web/src/lib/data-source/local/index.ts` | `apiTokens: { list: reject, create: reject, revoke: reject }` (501 sin tocar la BD); comentario de lo que necesita servidor actualizado. |
| `apps/web/src/lib/data-source/local/local-data-source.test.ts` | Las tres operaciones añadidas a `rejects unsupported operations with 501`. |
| `apps/web/src/lib/query-keys.ts` | `apiTokens: ['api-tokens']`. |
| `apps/web/src/features/api-tokens/queries.ts` (nuevo) | `apiTokensQuery`, `useCreateApiToken`, `useRevokeApiToken`; las mutaciones invalidan `queryKeys.apiTokens`. `useCreateApiToken` lleva `gcTime: 0` (cambio de Gate 2): la mutación, y con ella el valor del token, sale de la mutation cache en cuanto nadie la observa. |
| `apps/web/src/features/api-tokens/api-tokens-section.tsx` (nuevo) | `ApiTokensSection` (Card), `CreateTokenForm` (react-hook-form + `zodResolver(createApiTokenSchema)`, caducidad con `setValueAs` `''`→`undefined`), valor recién creado en `useState<{ id, token }>` con `CopyUrlField`, `TokenList` con `useQuery` (cargando / error / vacío / `<ul className="divide-y">`), `TokenRow` (fechas con `useFormat().dateTime`, «Nunca usado», «Sin caducidad», «Caduca/Caducó el …» y `Badge variant="warning"` «Caducado»), `RevokeDialog` (AlertDialog que nombra el token; toasts de éxito y error; oculta el valor si se revoca ese token). |
| `apps/web/src/features/api-tokens/api-tokens-section.test.tsx` (nuevo) | 14 tests de componente (T6–T8). Servidor falso con estado: `POST` añade, `DELETE` quita, y registra cada petición. |
| `apps/web/src/routes/_app/settings.tsx` | `{!local && <ApiTokensSection />}` tras `CalendarFeedSection` (sin loader ni `Suspense`). |
| `apps/web/src/i18n/locales/{es,en}.json` | Namespace `apiTokens.*` (26 claves, mismas en ambos). |
| `apps/web/src/features/settings/settings-page.test.tsx` | Mock `GET /me/api-tokens` y test `shows the API tokens card`. |
| `apps/web/src/features/mobile/local-mode.test.tsx` | «Tokens de API» en la lista de títulos ausentes (el `afterEach` ya afirma que no hay ninguna petición). |
| `apps/web/src/features/settings/use-user-locale.test.tsx`, `features/notifications/local-reminders-refresh.test.tsx`, `features/oidc/account-link-section.test.tsx`, `features/vehicles/vehicle-save-errors.test.tsx` | Mock `'GET /me/api-tokens': { body: [] }`. `app-navigation` y `csv-import-wizard` revisados: no llegan a pintar `/settings`, no lo necesitan. |
| `apps/web/src/test/render-app.tsx` | Mock `GET /me/api-tokens` en el arranque en frío, que pinta `/settings` (ver desviaciones). |
| `CHANGELOG.md` | La entrada «Tokens de API personales» dice que se crean, ven y revocan desde *Ajustes › Tokens de API* y que la sección no aparece en «En este teléfono». |
| `specs/api-tokens-web/tasks.md`, `progress/current.md` | T1–T12 marcadas; bitácora. |

## Trazabilidad

| R | Archivo › test |
|---|---|
| R1 | `api-tokens-section.test.tsx` › `creates a token without expiry`, `revokes a token after confirming`, `lists name, creation, last use and expiry` (las tres rutas por `http.ts`) |
| R2 | `local/local-data-source.test.ts` › `rejects unsupported operations with 501` |
| R3 | `settings/settings-page.test.tsx` › `shows the API tokens card`; `api-tokens-section.test.tsx` › `offers a name and an optional expiry` |
| R4 | `mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` (+ `afterEach`: `fetchMock` sin llamadas) |
| R5 | `api-tokens-section.test.tsx` › `offers a name and an optional expiry` |
| R6 | › `creates a token without expiry`, `creates a token that expires in 90 days` |
| R7 | › `validates the name` |
| R8 | › `shows the new token once with a copy button` |
| R9 | › `shows the new token once with a copy button` |
| R10 | › `never shows the token value in the list`, `does not show the value again after remounting`, `does not keep the token value in the mutation cache after unmounting` |
| R11 | › `keeps the form when creating fails` |
| R12 | › `shows the new token once with a copy button` (segunda petición `GET`) |
| R13 | › `lists name, creation, last use and expiry` |
| R14 | › `shows an empty state` |
| R15 | › `shows an error inside the card when the list fails` |
| R16 | › `revokes a token after confirming` (Cancelar no envía nada) |
| R17 | › `revokes a token after confirming` |
| R18 | › `keeps the token when revoking fails` |
| R19 | `i18n/locales.test.ts` (compara claves es/en) |
| R20 | › `hides the new value when its token is revoked` (revocar otro token lo conserva; revocar el suyo lo oculta) |

## `pnpm harness --full`

```
[OK]    129 features: 116 done, 12 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #117 api-tokens-web (in_progress)
[OK]    Rama actual: feat/api-tokens-web
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test     (web 138 ficheros / 1078 tests, api 59 / 912, shared 46 / 372, db 1 / 3)
[OK]    Arnés en verde.
```

Además: `vitest run src/features/api-tokens --sequence.shuffle --sequence.seed=117` → 14/14.

## Revisión visual

El puerto 5173 ya estaba ocupado por otro proceso que no lancé yo, así que no usé `pnpm dev`. En su lugar: `vite build --outDir` en un directorio del scratchpad + API desde el código (`tsx src/server.ts`) en `127.0.0.1:3117` con `DATA_DIR` temporal y `WEB_DIST_DIR` a ese build. Usuario y dos tokens creados por la API, otro por la UI; capturas con playwright-core contra `/usr/bin/google-chrome`. Servidor parado por su PID al acabar.

- Claro: `/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/light.png`
- Oscuro: `/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/dark.png`
- Móvil (390×844): `/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/mobile.png`
- Error de validación: `/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/validation.png`
- Diálogo de revocar: `/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/revoke-dialog.png`

## Cambio pedido en Gate 2

- `features/api-tokens/queries.ts`: `gcTime: 0` en `useCreateApiToken`, para cumplir lo que promete `design.md` (el valor nunca queda en la caché de TanStack Query). Antes la respuesta `ApiTokenSecret` seguía en la mutation cache hasta su `gcTime` por defecto (5 min).
- `api-tokens-section.test.tsx` › `does not keep the token value in the mutation cache after unmounting`: crea un token, desmonta y espera a que la mutation cache del `QueryClient` quede vacía; comprueba además que ni los estados de mutación ni los datos de la query cache contienen el valor. Verificado que el test falla sin `gcTime: 0` y pasa con él.
- `pnpm harness --full` en verde de nuevo: lint, typecheck, test (web 138 / 1078, api 59 / 912, shared 372, db 3, e2e 6).

## Desviaciones del spec

- `apps/web/src/test/render-app.tsx` no figura en `design.md`, pero su arranque en frío pinta `/settings` y `mockApi` falla con una ruta no declarada: sin `'GET /me/api-tokens'` fallaban todos los ficheros que importan `renderApp`. Es el mismo cambio que pide T9 («añadir el mock a los tests que pintan `/settings`»), en el helper compartido.
- No se usó `ConfirmDialog` de calendario ni se extrajo nada compartido: `RevokeDialog` sigue el de `ReportSharesSection`, como dice el diseño.
- No hay toast de éxito al crear un token (el diseño no lo pide; el campo con el valor ya lo confirma).
