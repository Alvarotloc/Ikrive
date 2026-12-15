# Design — api-tokens-web

Solo web. La API, los esquemas y la tabla `api_tokens` ya existen (#116); no hay cambios en `apps/api`, `packages/shared` ni `packages/db`.

## Contrato que se consume (ya implementado)

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/api/me/api-tokens` | — | 200 `ApiToken[]` (más reciente primero) |
| `POST` | `/api/me/api-tokens` | `CreateApiToken` (`name` 1–100 recortado, `expiresInDays?` 1–365) | 201 `ApiTokenSecret` (`token` = `ikv_…`, solo aquí) · 400 problem |
| `DELETE` | `/api/me/api-tokens/:id` | — | 204 · 404 problem |

Las tres exigen sesión (`requireSession`): cookie en la web y el bearer de sesión de Better Auth en la app nativa «Mi servidor» (R16 de #116), así que la tarjeta funciona en ambos. Con un token `ikv_` responderían 403, pero la web nunca usa uno.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| Datos | `apps/web/src/lib/data-source/types.ts` | `apiTokens: { list(): Promise<ApiToken[]>; create(body: CreateApiToken): Promise<ApiTokenSecret>; revoke(id: string): Promise<void> }` |
| Datos | `apps/web/src/lib/data-source/http.ts` | `API_TOKENS_PATH = '/me/api-tokens'`; `api.get`, `api.post`, `api.delete(\`${API_TOKENS_PATH}/${id}\`)` |
| Datos | `apps/web/src/lib/data-source/local/index.ts` | `apiTokens: { list: reject, create: reject, revoke: reject }` (como `calendarFeed`) |
| Datos | `apps/web/src/lib/query-keys.ts` | `apiTokens: ['api-tokens'] as const` |
| Feature | `apps/web/src/features/api-tokens/queries.ts` | `apiTokensQuery`, `useCreateApiToken`, `useRevokeApiToken` (invalidan `queryKeys.apiTokens` en `onSuccess`) |
| Feature | `apps/web/src/features/api-tokens/api-tokens-section.tsx` | `ApiTokensSection` (tarjeta), `CreateTokenForm`, `TokenList`, `TokenRow`, `RevokeDialog` |
| Ruta | `apps/web/src/routes/_app/settings.tsx` | `{!local && <ApiTokensSection />}` justo después de `CalendarFeedSection` |
| i18n | `apps/web/src/i18n/locales/{es,en}.json` | Namespace `apiTokens.*` |
| Docs | `CHANGELOG.md` | Completar la entrada de tokens de API: se gestionan desde Ajustes |

## UI

`Card` con `CardTitle`/`CardDescription` (patrón de `CalendarFeedSection` y `ReportSharesSection`):

1. **Formulario** (`react-hook-form` + `zodResolver(createApiTokenSchema)`): `FormField` «Nombre» (`Input`, `maxLength` sin poner, para que el error de 100 sea visible y verificable) y `FormField` «Caducidad» (`Select`, opción vacía = «Sin caducidad»; `setValueAs` convierte `''` en `undefined` y el resto en `number`, como `odometerReminderWeekday` en Ajustes). Botón `accent` «Crear token», deshabilitado mientras `isPending`. Los errores de validación los traduce `i18n/zod.ts` (`validation.required`, `validation.maxLength`).
2. **Valor recién creado**: en estado local del componente (`useState<string>()`), nunca en la caché de TanStack Query ni en `localStorage`. Se pinta con `CopyUrlField` (`url={token}`, `label` «Tu nuevo token», `hint` «Cópialo ahora: no se volverá a mostrar.», `copiedMessage` «Token copiado»). Tras crear: `form.reset()`. Crear otro token sustituye el valor mostrado.
3. **Lista** con `useQuery(apiTokensQuery)` (no `useSuspenseQuery` ni loader): `Cargando…` / mensaje de error / «Todavía no has creado ningún token.» / `<ul className="divide-y">` con una fila por token: nombre (`font-semibold`), «Creado el …», «Último uso: …» o «Nunca usado», y caducidad. Fechas con `useFormat().dateTime`. «Caducó el …» va con `Badge variant="warning"` («Caducado») para que se vea sin leer la fecha; la comparación es `new Date(expiresAt) <= new Date()` al pintar.
4. **Revocar**: botón `ghost` destructivo por fila → `AlertDialog` (título «¿Revocar el token «{{name}}»?», descripción «Los scripts e integraciones que lo usen dejarán de funcionar al momento.»), confirmación `destructive`. Éxito: toast «Token revocado»; error: toast `apiTokens.revokeError`.

Móvil: el formulario apila sus campos (`grid sm:grid-cols-[1fr_auto_auto]`); la fila envuelve con `flex-wrap`. Modo oscuro: solo componentes y tokens existentes.

## Tipos

```ts
// queries.ts
export const apiTokensQuery: UseQueryOptions<ApiToken[]>;
export function useCreateApiToken(): UseMutationResult<ApiTokenSecret, Error, CreateApiToken>;
export function useRevokeApiToken(): UseMutationResult<void, Error, string>;
// api-tokens-section.tsx
export function ApiTokensSection(): JSX.Element;
```

## Tests

- `apps/web/src/features/api-tokens/api-tokens-section.test.tsx`: `renderWithProviders` + `mockApi` (`GET /settings`, `GET/POST /me/api-tokens`, `DELETE /me/api-tokens/:id`), `Toaster` como en `calendar-feed-section.test.tsx`. Fechas fijas lejanas (2020 y 2099) para «Caducó»/«Caduca» sin falsear el reloj.
- `apps/web/src/features/settings/settings-page.test.tsx`: la tarjeta aparece en la web.
- `apps/web/src/features/mobile/local-mode.test.tsx`: en el test de Ajustes que oculta canales y calendario se añade «Tokens de API».
- `apps/web/src/lib/data-source/local/local-data-source.test.ts`: las tres operaciones en `rejects unsupported operations with 501`.
- `apps/web/src/i18n/locales.test.ts` ya compara las claves de `es` y `en`.
- Los tests que pintan `/settings` en modo servidor declaran `'GET /me/api-tokens': { body: [] }` (`mockApi` falla con rutas no declaradas): `settings-page.test.tsx`, `use-user-locale.test.tsx`, `local-reminders-refresh.test.tsx` y los demás que naveguen a `/settings` (`account-link-section`, `app-navigation`, `csv-import-wizard`, `vehicle-save-errors`: revisar cada uno).

## Alternativas descartadas

- **Cargar la lista en el loader de `/settings` con `useSuspenseQuery`** (como canales y calendario): si `/me/api-tokens` falla (p. ej. la app nativa contra un servidor anterior a v0.5.0, que da 404), fallaría la página de Ajustes entera. Con `useQuery` dentro de la tarjeta el error se queda en ella (R15), como en `ReportSharesSection`.
- **Formulario en un diálogo** (como `ChannelFormDialog`): solo son dos campos, y el valor recién creado tiene que quedarse visible en la tarjeta después de cerrarlo; un diálogo obligaría a decidir qué pasa con el valor al cerrarlo. Inline, como en `ReportSharesSection`.
- **Campo numérico libre de días** (1–365): más validación y errores que mostrar para un caso raro; los preajustes cubren lo habitual.

## Decisiones a validar

1. **Opciones de caducidad**: «Sin caducidad» (por defecto), 30, 90, 180 y 365 días. Por defecto sin caducidad porque el caso principal (Home Assistant) es una integración permanente.
2. **Copiar sin portapapeles**: `CopyUrlField` oculta el botón cuando no hay `navigator.clipboard` (http en red local, contexto no seguro). Se mantiene ese comportamiento: el campo sigue siendo seleccionable. R9 lo refleja.
3. **El valor dura lo que el componente**: se ve hasta crear otro token o salir de Ajustes; no hay botón «Ya lo he copiado». Si se revoca el token cuyo valor se muestra, el valor se oculta (comparando `id`, R20).
4. **Ubicación**: debajo de «Calendario», antes de «Apariencia». También en la app nativa con servidor.

## Riesgos

- Tests que pintan `/settings` y no declaran `GET /me/api-tokens` fallarán al añadir la tarjeta: se cubren en T9.
- `CopyUrlField` tiene la prop `url`; reutilizarlo con un token es solo un nombre. No se renombra para no tocar calendario e informe.

## Fuera de alcance

- Documentación de uso, ejemplos de Home Assistant y OpenAPI (`api-openapi-docs`).
- Editar o renombrar un token, permisos por token y cambios en la API.
- E2E y capturas del README.
