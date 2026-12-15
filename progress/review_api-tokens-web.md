# Review — #117 api-tokens-web

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/web/src/features/api-tokens/api-tokens-section.test.tsx` › `creates a token without expiry` (POST a `/me/api-tokens` con cuerpo exacto), `revokes a token after confirming` (DELETE a `/me/api-tokens/t1`), `lists name, creation, last use and expiry` (GET). Todo pasa por `httpDataSource` vía `mockApi`.
- R2: [x] `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `rejects unsupported operations with 501` (Problem 501 exacto para `list`/`create`/`revoke`, `statements` vacío y store vacío).
- R3: [x] `features/settings/settings-page.test.tsx` › `shows the API tokens card` (heading, `Authorization: Bearer`); `api-tokens-section.test.tsx` › `offers a name and an optional expiry` (además afirma «No da acceso a la administración ni a tu cuenta»).
- R4: [x] `features/mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` («Tokens de API» ausente) + `afterEach` con `expect(fetchMock).not.toHaveBeenCalled()`.
- R5: [x] › `offers a name and an optional expiry` (opciones exactas y «Sin caducidad» seleccionada).
- R6: [x] › `creates a token without expiry` (cuerpo `{ name }` recortado, sin `expiresInDays`), `creates a token that expires in 90 days` (`{ name, expiresInDays: 90 }`).
- R7: [x] › `validates the name` (vacío, solo espacios, 101 caracteres; `aria-invalid`, mensaje y 0 POST).
- R8: [x] › `shows the new token once with a copy button` (valor, `readonly`, descripción accesible del aviso, nombre vaciado; el selector vuelve a «Sin caducidad» en el test de 90 días).
- R9: [x] › `shows the new token once with a copy button` (`writeText` con el valor exacto y toast «Token copiado»).
- R10: [x] › `never shows the token value in the list`, `does not show the value again after remounting` (misma QueryClient, valor ausente del documento), `does not keep the token value in the mutation cache after unmounting` (tras desmontar, la mutation cache queda vacía y ni sus estados ni los datos de la query cache contienen el valor).
- R11: [x] › `keeps the form when creating fails` (toast de error, nombre y caducidad conservados, sin campo de valor).
- R12: [x] › `shows the new token once with a copy button` (`GET` pasa de 1 a 2).
- R13: [x] › `lists name, creation, last use and expiry` (los tres casos de caducidad, «Nunca usado», badge «Caducado» solo en el caducado).
- R14: [x] › `shows an empty state`.
- R15: [x] › `shows an error inside the card when the list fails` (mensaje y formulario utilizable); el aislamiento respecto al resto de Ajustes se debe a `useQuery` sin loader en `settings.tsx`.
- R16: [x] › `revokes a token after confirming` (diálogo con el nombre; Cancelar → 0 DELETE).
- R17: [x] › `revokes a token after confirming` (DELETE exacto, toast «Token revocado», GET = 2, fila desaparece).
- R18: [x] › `keeps the token when revoking fails`.
- R19: [x] `apps/web/src/i18n/locales.test.ts` (paridad de claves); 26 claves `apiTokens.*` idénticas en `es.json` y `en.json`.
- R20: [x] › `hides the new value when its token is revoked` (revocar otro lo conserva; revocar el suyo lo oculta).

## Tasks
- T1..T12: [x]

## Checkpoints
- C1: [x] harness 0, una sola feature activa (#117 in_progress), rama `feat/api-tokens-web`.
- C2: [x] spec completo, EARS, tabla de acceptance completa, tasks marcadas, cada R con test leído.
- C3: [x] diff limitado a lo previsto en `design.md`; única desviación `apps/web/src/test/render-app.tsx` (añadir el mock `GET /me/api-tokens` al arranque en frío que pinta `/settings`), justificada en el informe y equivalente a T9.
- C4: [x] Web: `features/api-tokens/`, `queryOptions`, textos en es/en, componentes reutilizados (`Card`, `FormField`, `CopyUrlField`, `AlertDialog`, `Badge`). Sin cambios de API/BD/shared (no aplican).
- C5: [x] sin `any`/`@ts-ignore`, sin `console.log` ni TODOs; fechas con `useFormat().dateTime` (son timestamps, no fechas sin hora). Ficheros subidos: no aplica.
- C6: [x] `pnpm harness --full` en verde, re-ejecutado en esta segunda revisión (web 138/1078, api 59/912); tests afirman resultados concretos; capturas claro, oscuro y móvil referenciadas y revisadas.
- C7: [x] `impl_api-tokens-web.md` con archivos, mapa R→test y salida; `current.md` al día; `PLAN.md` no requiere cambio (la fase 10 sigue abierta: queda `api-openapi-docs`).

## Segunda revisión (cambio pedido en Gate 2)
- `apps/web/src/features/api-tokens/queries.ts` — `useCreateApiToken` lleva `gcTime: 0`: la mutación (y el `ApiTokenSecret`) se elimina de la mutation cache en cuanto no hay observadores. Mientras la tarjeta está montada sigue ahí, pero el valor ya se muestra en ese momento; tras desmontar desaparece. Resuelve el aviso 1 de la revisión anterior y cumple «nunca en la caché de TanStack Query» de `design.md`. `useRevokeApiToken` no cambia (no transporta secretos).
- Test `api-tokens-section.test.tsx:248` › `does not keep the token value in the mutation cache after unmounting`: es real. `createTestQueryClient` (`apps/web/src/test/render.tsx:14`) no fija `gcTime` en mutaciones (5 min por defecto), así que sin `gcTime: 0` el `waitFor` sobre `getMutationCache().getAll()` con longitud 0 fallaría; además afirma que ni estados de mutación ni datos de queries contienen el valor.
- El flujo de `CreateTokenForm` usa `mutateAsync` y guarda `{ id, token }` en estado local, así que `gcTime: 0` no afecta a R8/R9/R11/R12/R20 (sus tests siguen en verde).
- El resto del diff no ha cambiado respecto a la revisión anterior (mismos 18 ficheros modificados + `features/api-tokens/`).

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- Las capturas están en el scratchpad (`/tmp/claude-1000/s/346626073625/scratchpad/api-tokens-web-O7OuKU/shots/`), que puede borrarse al reiniciar.
- En la captura móvil el botón «Crear token» (variante `accent`) se ve con poco contraste en claro; es el estilo existente de la variante, no un cambio de esta feature.

## Cambios requeridos
Ninguno.
