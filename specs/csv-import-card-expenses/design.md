# Design — csv-import-card-expenses

Cambio solo de textos (i18n) y tests en `apps/web`. Sin API, BD, `packages/` ni contrato HTTP.

## Decisiones a validar en Gate 1

- **También cambia `csvImport.description`** (cabecera de `/import`), aunque hoy no enumera tipos («Trae el historial de un vehículo…»): el acceptance pide que la pantalla mencione los otros gastos, así que pasa a enumerar los cuatro tipos como la tarjeta.
- **Orden de la enumeración:** repostajes, mantenimientos, otros gastos y lecturas de kilometraje, el mismo que la entrada de v0.4.0 en `CHANGELOG.md`.
- **Sin entrada en `CHANGELOG.md`:** es un retoque de texto sin cambio de comportamiento. Si se quiere, iría en `[Unreleased]` › `Fixed`.

## Estado actual

- `apps/web/src/routes/_app/settings.tsx` pinta `csvImport.settingsCard.description` en la tarjeta; `apps/web/src/routes/_app/import.tsx` pinta `csvImport.description` en `PageHeader`.
- Los cuatro parsers (`packages/shared/src/csv-import/{fuelio,drivvo,lubelogger,generic}.ts`) crean filas `expense`, y el asistente ya ofrece el tipo «Gastos» (`csvImport.kinds.expense`). Solo los textos se quedan atrás.
- Ningún test comprueba hoy estas dos descripciones: `settings-page.test.tsx` › `links to the CSV import` y `local-mode.test.tsx` solo miran el título y el enlace. `locales.test.ts` exige las mismas claves en `es` y `en`.

## Textos

| Clave | `es` | `en` |
|---|---|---|
| `csvImport.settingsCard.description` | Añade a un vehículo los repostajes, mantenimientos, otros gastos y lecturas de kilometraje que exportaste en CSV desde Fuelio, Drivvo, LubeLogger u otra app. | Add to a vehicle the refuels, maintenance records, other expenses and odometer readings you exported as CSV from Fuelio, Drivvo, LubeLogger or another app. |
| `csvImport.description` | Trae los repostajes, mantenimientos, otros gastos y lecturas de kilometraje de un vehículo desde Fuelio, Drivvo, LubeLogger o cualquier CSV. Antes de guardar nada verás qué se va a importar. | Bring a vehicle's refuels, maintenance records, other expenses and odometer readings from Fuelio, Drivvo, LubeLogger or any CSV. You will see what is going to be imported before anything is saved. |

## Archivos por capa

- `apps/web/src/i18n/locales/es.json`, `apps/web/src/i18n/locales/en.json`: las dos claves de la tabla. Ninguna clave nueva ni borrada.
- `apps/web/src/features/settings/settings-page.test.tsx` › `links to the CSV import`: aserción de la descripción de la tarjeta (R1) y, tras navegar, de la cabecera de `/import` (R2), con el texto exacto.
- `apps/web/src/i18n/locales.test.ts`: test nuevo para R3.

## Impacto en UI

Solo cambia la longitud de dos párrafos (`CardDescription` y la descripción de `PageHeader`), que ya ajustan línea. Sin componentes nuevos ni estados nuevos; móvil y modo oscuro sin cambios.

## Alternativas descartadas

- **Decir «gastos» a secas** (como `csvImport.kinds.expense`): la app llama a la sección «Otros gastos» y los repostajes y mantenimientos también son gastos; «gastos» solo sería ambiguo.
- **Texto genérico sin enumerar** («todo el historial»): evita que se desfase otra vez, pero el usuario deja de saber qué se importa y el acceptance pide nombrar los otros gastos.
- **Comprobar el inglés renderizando la app en `en`:** los tests de la web renderizan en español; un test de los JSON (R3) cubre el inglés sin montar la app.

## Riesgos

- Que otro test busque el texto antiguo con `getByText`: hoy no hay ninguno (`grep` de «repostajes, mantenimientos» y «historial de un vehículo» en `apps/web/src` solo da los JSON).

## Fuera de alcance

- Otros textos del asistente (`genericIntro`, avisos, resultado), el README y `docs/`.
- Cualquier cambio en lo que importa el CSV.
