# Implementación — csv-import-card-expenses

## Cambios por archivo

- `apps/web/src/i18n/locales/es.json`: `csvImport.description` y `csvImport.settingsCard.description` con los textos exactos de design › Textos (enumeran repostajes, mantenimientos, otros gastos y lecturas de kilometraje).
- `apps/web/src/i18n/locales/en.json`: las mismas dos claves con los textos en inglés de design › Textos. Ninguna clave nueva ni borrada.
- `apps/web/src/features/settings/settings-page.test.tsx` › `links to the CSV import`: `getByText` con la descripción exacta de la tarjeta antes de pulsar el enlace (T2) y con la descripción exacta de la cabecera de `/import` tras navegar (T3).
- `apps/web/src/i18n/locales.test.ts`: test nuevo `the CSV import texts mention the other expenses`: para `es` y `en`, ambas descripciones contienen `expenses.title.toLowerCase()` (T4).

## Trazabilidad

| Requirement | Archivo › test |
|---|---|
| R1 | `apps/web/src/features/settings/settings-page.test.tsx` › `links to the CSV import` (descripción de la tarjeta) |
| R2 | `apps/web/src/features/settings/settings-page.test.tsx` › `links to the CSV import` (cabecera de `/import`) |
| R3 | `apps/web/src/i18n/locales.test.ts` › `the CSV import texts mention the other expenses` (y `es and en define the same keys`) |
| R4 | `pnpm harness --full` en verde; `settings-page.test.tsx`, `src/features/mobile/local-mode.test.tsx`, `src/features/csv-import/csv-import-wizard.test.tsx` y `locales.test.ts` incluidos (4 ficheros, 63 tests en una pasada dedicada) |

## `pnpm harness --full`

```
[OK]    129 features: 113 done, 15 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #114 csv-import-card-expenses (in_progress)
[OK]    Rama actual: feat/csv-import-card-expenses
[OK]    pnpm lint
[OK]    pnpm typecheck
apps/mobile     45 pass
packages/shared 45 ficheros, 368 tests
packages/db     1 fichero, 3 tests
apps/api        57 ficheros, 872 tests
apps/web        137 ficheros, 1061 tests
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Desviaciones

- T5 (`pnpm --filter @ikrive/web test`) se ha cubierto con la pasada de la web dentro de `pnpm harness --full` (más una pasada de los cuatro ficheros afectados), en lugar de una pasada extra de toda la suite de la web, para no repetirla.
- Sin capturas (claro/oscuro/móvil): solo cambia el texto de dos párrafos que ya ajustan línea, sin componentes ni estilos nuevos (design › Impacto en UI). Mismo criterio que `impl_en-angle-quotes.md`.
- Sin entrada en `CHANGELOG.md`, como indica el design.
