# Tasks — api-docs-link

- [ ] T1 — Añadir `docs`, `docsInNewTab`, `docsInBrowser` y `docsError` a `apiTokens` en `apps/web/src/i18n/locales/es.json` y `en.json` con los textos de `design.md`. `locales.test.ts` comprueba que ambos idiomas tienen las mismas claves. Cubre: R5, R7.
- [ ] T2 — `ApiDocsLink` en `apps/web/src/features/api-tokens/api-tokens-section.tsx`, bajo la descripción de la tarjeta: `apiUrl('/api/docs')`, `target`, `rel`, icono y texto `sr-only`. Cubre: R1, R2, R5.
- [ ] T3 — En nativo, `onClick` con `preventDefault`, `import('@/lib/native-browser')`, `openInBrowser(url)` y toast si rechaza. Actualizar el comentario de `apps/web/src/lib/native-browser.ts`. Cubre: R3, R4.
- [ ] T4 — Test `links to the API docs in a new tab on the web` en `apps/web/src/features/api-tokens/api-tokens-section.test.tsx`: enlace «Ver la documentación de la API (se abre en una pestaña nueva)» con `href`, `target` y `rel`; al pulsarlo no se cancela el evento ni se llama a `openInBrowser` (mock de `@/lib/native-browser`). Cubre: R1, R5.
- [ ] T5 — Test `opens the API docs of the configured server in the system browser in the app` en el mismo fichero (`vi.stubEnv('MODE', 'native')` y `setServerMode('https://ikrive.example.com')`): enlace «… (se abre en el navegador)» con `href` `https://ikrive.example.com/api/docs`; al pulsarlo se cancela el evento y `openInBrowser` recibe esa URL una vez. Cubre: R2, R3, R5.
- [ ] T6 — Test `shows an error when the system browser cannot be opened` en el mismo fichero: `openInBrowser` rechaza y aparece «No se ha podido abrir la documentación». Cubre: R4.
- [ ] T7 — En `apps/web/src/features/mobile/local-mode.test.tsx`, `settings show device notifications and hide channels and calendar feed`: afirmar que no hay ningún enlace con el nombre `/documentación de la API/`. Cubre: R6.
- [ ] T8 — Test `has the API docs link texts in both languages` en `apps/web/src/i18n/locales.test.ts`: las cuatro claves con su texto en `es` y en `en`. Cubre: R7.
- [ ] T9 — Mencionar el enlace en `docs/api.md` (› Referencia de la API) y en la entrada «Documentación de la API» de `CHANGELOG.md` (Unreleased). Cubre: R1, R2.
- [ ] T10 — Revisión visual de la tarjeta en claro, oscuro y móvil; rutas de las capturas en `progress/impl_api-docs-link.md`. Cubre: R1.
- [ ] T11 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_api-docs-link.md`. Cubre: R1, R2, R3, R4, R5, R6, R7.
