# Review — #114 csv-import-card-expenses

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/web/src/features/settings/settings-page.test.tsx:142` › `links to the CSV import`: `getByText` con el texto exacto en español de la tarjeta, renderizado en Ajustes.
- R2: [x] `apps/web/src/features/settings/settings-page.test.tsx:167` › `links to the CSV import`: tras navegar a `/import` (con `pathname === '/import'` y el h1 comprobados), `getByText` con el texto exacto en español de la cabecera.
- R3: [x] `apps/web/src/i18n/locales.test.ts:133` › `the CSV import texts mention the other expenses`: para `es` y `en`, las dos claves contienen `expenses.title.toLowerCase()` («otros gastos» / «other expenses», comprobado en los JSON, línea 442). La paridad de claves la cubre `es and en define the same keys`.
- R4: [x] `pnpm harness --full` ejecutado por el reviewer: verde (lint, typecheck; shared 368, db 3, api 872, web 1061 tests). Incluye `settings-page.test.tsx`, `local-mode.test.tsx`, `csv-import-wizard.test.tsx` y `locales.test.ts`.

## Tasks
- T1..T6: [x]. T5 se cubrió con la pasada de la web dentro de `pnpm harness --full`, justificado en `progress/impl_csv-import-card-expenses.md` › Desviaciones; equivale a lo pedido.

## Checkpoints
- C1: [x] Arnés en verde; una sola feature activa (#114 `in_progress`); rama `feat/csv-import-card-expenses`.
- C2: [x] `requirements.md`, `design.md`, `tasks.md` presentes; EARS con un `DEBE` por requirement; la tabla cubre los tres acceptance; tasks `[x]`; cada `R<n>` con test leído.
- C3: [x] El diff solo toca `es.json`, `en.json`, `settings-page.test.tsx`, `locales.test.ts` (los archivos de design › Archivos por capa) y `progress/`, `tasks.md`, `feature_list.json` (estado). Los textos coinciden carácter a carácter con design › Textos. Ninguna clave añadida ni borrada.
- C4: [x] No aplica API/BD/shared; textos en `es.json` y `en.json`.
- C5: [x] Sin `any`, `@ts-ignore`, `console.log` ni TODOs; el inglés no usa comillas angulares.
- C6: [x] `pnpm harness --full` en verde; los tests afirman el texto exacto o su contenido. Sin capturas, justificado en impl (solo cambia el texto de dos párrafos que ya ajustan línea, design › Impacto en UI).
- C7: [x] `progress/impl_csv-import-card-expenses.md` con archivos, mapa `R<n> → test` y salida; `progress/current.md` describe la sesión; `docs/PLAN.md` no cambia (ni cierra fase ni cambia decisiones).

## Hallazgos
Ninguno.

## Avisos para el humano (no bloquean)
- Sin entrada en `CHANGELOG.md`, como decidió el design; si se quiere, iría en `[Unreleased]` › `Fixed`.
- R3 solo comprueba que «other expenses» aparece en inglés, no el texto exacto en inglés; los textos sí coinciden con el design (revisado en el diff).

## Cambios requeridos
Ninguno.
