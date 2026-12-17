# Review — #131 api-docs-link

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests

Rutas desde `apps/web/src/`. Todos los tests abiertos y leídos.

- R1: [x] `features/api-tokens/api-tokens-section.test.tsx:131` › `links to the API docs in a new tab on the web` (comprueba `href="/api/docs"`, `target`, `rel`, que el clic no se cancela y que no se abre el navegador nativo)
- R2: [x] mismo fichero `:147` › `opens the API docs of the configured server in the system browser in the app` (`href` `https://ikrive.example.com/api/docs`)
- R3: [x] mismo test (`defaultPrevented` y una única llamada a `openInBrowser` con esa URL)
- R4: [x] mismo fichero `:163` › `shows an error when the system browser cannot be opened` (toast visible con el texto de `docsError`)
- R5: [x] tests de R1 y R2 (nombre accesible completo, con el sufijo de cada plataforma)
- R6: [x] `features/mobile/local-mode.test.tsx` › `settings show device notifications and hide channels and calendar feed` (ningún enlace `/documentación de la API/`, con la página ya pintada)
- R7: [x] `i18n/locales.test.ts:150` › `has the API docs link texts in both languages` (texto exacto de las cuatro claves) y `:31` › `es and en define the same keys`

## Tasks

- T1..T11: [x]

## Checkpoints

- C1: [x] Arnés en verde, una sola feature activa (#131), rama `feat/api-docs-link`.
- C2: [x] Spec completo, EARS con un `DEBE` por requirement y tabla que cubre los cinco `acceptance`.
- C3: [x] El diff toca solo los archivos de `design.md`, más `progress/`, el spec y `feature_list.json`. El alta de #133 (b955962) la pidió el humano.
- C4: [x] Código en `features/api-tokens/`, textos en ambos idiomas, `native-browser` solo con `import()`. API, propiedad y BD: no aplica, sin cambios.
- C5: [x] Sin `any`, `console.log` ni TODOs. Fechas y ficheros: no aplica.
- C6: [x] Harness completo en verde, tests con resultados concretos y capturas revisadas.
- C7: [x] `impl_api-docs-link.md` y `current.md` al día. `docs/PLAN.md` no necesita cambios: no cierra fase ni cambia decisiones.

## Verificación

- `pnpm harness --full`: no lo he repetido. He leído el log de la ejecución del leader (`/tmp/claude-1000/s/553496836462/scratchpad/harness-131.log`): termina en «Arnés en verde», con web 1172, API 955 y db 3 tests pasados. Sus tests empezaron a las 10:37, después del último cambio del árbol (10:36:52), así que corresponde a este código.
- Capturas: vistas las seis (claro, oscuro, móvil claro y oscuro, 320 px y foco). El subrayado fijo pedido en Gate 1 está, el foco se ve y no hay desbordamiento.

## Hallazgos

Ninguno que bloquee.

## Avisos para el humano (no bloquean)

- La apertura real de la Custom Tab en Android no se ha probado: los tests simulan `openInBrowser`. Se puede comprobar a mano con la APK de depuración.
- Los E2E (`pnpm test:e2e`) no se han ejecutado; el spec no los pide.
- `docs/api.md:31`: la frase nueva queda justo antes de los dos puntos que introducen la lista («Para abrirla, pulsa … en Ajustes › Tokens de API:»), y la lista incluye también `/api/openapi.json`, a la que el botón no lleva directamente. Se leería mejor con la frase del enlace en el punto de `/api/docs`.
- Las capturas del README no necesitan regenerarse por esto: `docs/screenshots/settings.png` no llega a mostrar la tarjeta «Tokens de API».

## Cambios requeridos

Ninguno.
