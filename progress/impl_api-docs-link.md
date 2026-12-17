# Implementación — api-docs-link (#131)

**Estado: done.** T1–T11 hechas y `pnpm harness --full` en verde. Sin commits.

## Cambios por archivo

- `apps/web/src/features/api-tokens/api-tokens-section.tsx`: componente interno `ApiDocsLink`, bajo la descripción de la tarjeta. En nativo cancela la navegación, carga `@/lib/native-browser` con `import()` y llama a `openInBrowser`; si algo rechaza, muestra el toast `apiTokens.docsError`. Subrayado fijo (corrección de Gate 1) y contorno de foco igual que en los botones.
- `apps/web/src/i18n/locales/{es,en}.json`: `docs`, `docsInNewTab`, `docsInBrowser` y `docsError` en `apiTokens`.
- `apps/web/src/lib/native-browser.ts`: solo comentarios.
- Tests: `api-tokens-section.test.tsx` (3 nuevos), `locales.test.ts` (1 nuevo) y `local-mode.test.tsx` (una aserción más).
- `docs/api.md` y `CHANGELOG.md`: una frase en cada uno.

## Trazabilidad

Rutas desde `apps/web/src/`.

| R | Archivo › test |
|---|---|
| R1 | `features/api-tokens/api-tokens-section.test.tsx` › `links to the API docs in a new tab on the web` |
| R2 | mismo fichero › `opens the API docs of the configured server in the system browser in the app` |
| R3 | mismo fichero › `opens the API docs of the configured server in the system browser in the app` |
| R4 | mismo fichero › `shows an error when the system browser cannot be opened` |
| R5 | mismo fichero › los tests de R1 y R2 (nombre accesible completo) |
| R6 | `features/mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` |
| R7 | `i18n/locales.test.ts` › `has the API docs link texts in both languages` y `es and en define the same keys` |

## Revisión visual (T10)

Build de esta rama servido con `apps/api/dist/server.js` (el build que ya existía; la API no cambia) sobre un `DATA_DIR` temporal, y Chrome con Playwright. No se usó `pnpm dev`: así no se tocan los datos reales. Capturas de la tarjeta en `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/`:

- Claro: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/desktop-light.png`
- Oscuro: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/desktop-dark.png`
- Móvil 390 px: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/mobile-light.png` y `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/mobile-dark.png`
- Móvil 320 px: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/mobile-320.png`
- Foco con teclado: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/shots/desktop-light-focus.png`

Sin desbordamiento horizontal en ningún tamaño. Al pulsar el enlace se abrió `/api/docs` en una pestaña nueva, Swagger UI cargó y Ajustes siguió en la suya. El servidor se paró por su PID tras comprobar su línea de órdenes.

## Checks

`VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`, ejecutado una vez, código de salida 0:

```
pnpm lint         Checked 732 files. No fixes applied.
pnpm typecheck    OK
apps/mobile       45 passed
e2e (vitest)      6 passed
packages/shared   387 passed
packages/db       3 passed
apps/api          955 passed
apps/web          1172 passed (141 ficheros)
[OK] Arnés en verde.
```

Salida completa: `/tmp/claude-1000/s/553496836462/scratchpad/api-docs-link-OC1oLt/harness.log`.

## Desviaciones del spec

Ninguna de comportamiento. Dos detalles:

- El espacio que separa el texto visible del texto `sr-only` va fuera del `<span>`, no dentro como en el boceto de `design.md`: dentro se perdía y el nombre accesible quedaba «…de la API(se abre…». Lo detectaron los tests de T4 y T5.
- Las tasks se marcaron juntas al final, no una a una.

## Sin comprobar

- La apertura real de la Custom Tab en un dispositivo Android (riesgo ya previsto en `design.md`). En nativo solo hay tests de componente con `openInBrowser` simulado, y no se hicieron capturas del build nativo.
- Los E2E de Playwright (`pnpm test:e2e`) no se ejecutaron: el spec no los pide.
