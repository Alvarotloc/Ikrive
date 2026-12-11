# Tasks — csv-import-card-expenses

- [x] T1 — Cambiar `csvImport.settingsCard.description` y `csvImport.description` en `apps/web/src/i18n/locales/es.json` y `apps/web/src/i18n/locales/en.json` por los textos de design › Textos. Cubre: R1, R2, R3.
- [x] T2 — En `apps/web/src/features/settings/settings-page.test.tsx` › `links to the CSV import`: comprobar con `getByText` la descripción exacta de la tarjeta antes de pulsar el enlace. Cubre: R1.
- [x] T3 — En el mismo test, tras navegar a `/import`: comprobar con `getByText` la descripción exacta de la cabecera. Cubre: R2.
- [x] T4 — Test `the CSV import texts mention the other expenses` en `apps/web/src/i18n/locales.test.ts`: para `es` y `en`, `csvImport.settingsCard.description` y `csvImport.description` contienen `expenses.title.toLowerCase()`. Cubre: R3.
- [x] T5 — Ejecutar `pnpm --filter @ikrive/web test` y confirmar en verde `settings-page.test.tsx`, `local-mode.test.tsx`, `csv-import-wizard.test.tsx` y `locales.test.ts`. Cubre: R4.
- [x] T6 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_csv-import-card-expenses.md`. Cubre: R4.
