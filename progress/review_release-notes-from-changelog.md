# Review — #113 release-notes-from-changelog

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/mobile/test/release-notes.test.mjs` › `returns the section of the tag version without its heading`: igualdad exacta con la sección 1.1.0 del fixture, sin cabecera, sin blancos al inicio ni al final, con `###` y `####` dentro y cortando antes de `## [1.0.0]`.
- R2: [x] `release-notes.test.mjs` › `keeps the «Antes de actualizar» section of 0.4.0`: usa el `CHANGELOG.md` real. Comprueba que hay exactamente 2 avisos, su texto en negrita y que coinciden literalmente con el CHANGELOG.
- R3: [x] `release-notes.test.mjs` › `stops before the link definitions after the last section`: igualdad exacta `'### Added\n\n- First release.\n'` para la última sección, que va seguida de las definiciones de enlaces.
- R4: [x] `release-notes.test.mjs` › `fails when the changelog has no section for the version`: mensaje exacto con la versión y `CHANGELOG.md`. Incluye los casos parecidos `10.4.0` y `0.4.0-rc.1`.
- R5: [x] `release-notes.test.mjs` › `fails when the section is empty`: mensaje exacto. Cubre una sección vacía seguida de otra `##` y otra seguida solo de una definición de enlace.
- R6: [x] `release-notes.test.mjs` › `rejects tags that are not v<major>.<minor>.<patch>`: 5 tags no válidos (incluidos `''` y `-rc.1`), con un mensaje exacto que contiene el tag.
- R7: [x] `release-notes.test.mjs` › `rewrites relative links to the tag blob when a repository is given`: igualdad exacta. Reescribe los enlaces relativos conservando el `#ancla`, deja igual `https`, `mailto:`, `#…` y `/…`, y sin `repository` no cambia nada.
- R8: [x] `release-notes.test.mjs` › `cli prints the notes of the tag`: `spawnSync` con `cwd` distinto de la raíz, exit 0, stderr vacío y stdout igual a la función sobre el CHANGELOG real. Se prueba con `GITHUB_REPOSITORY` (enlace absoluto comprobado) y sin ella.
- R9: [x] `release-notes.test.mjs` › `cli prints a GitHub error and nothing on stdout when the section is missing`: exit distinto de 0, stdout vacío y stderr exacto `::error::CHANGELOG.md has no section [0.0.1]\n`.
- R10: [x] `apps/mobile/test/release-workflow.test.mjs` › `checks the changelog section before publishing anything`: el job `notes` existe con los pins, `.nvmrc` y el script con `$GITHUB_REF_NAME`. `needs: notes` aparece en `image` y en `android`.
- R11: [x] `release-workflow.test.mjs` › `uses the changelog section as release notes`: el script escribe en `$RUNNER_TEMP/notes.md`, se usa `create … --notes-file`, no queda ningún `--generate-notes` en el fichero y las notas se generan antes del `view`. El test ajustado `uploads the APK…` también pasa.
- R12: [x] `release-workflow.test.mjs` › `replaces the notes of an existing release`: rama `if gh release view … then gh release edit … --notes-file`, que va antes de `gh release upload`.
- R13: [x] `apps/mobile/test/docs.test.mjs` › `documents how release notes come from the changelog`: busca solo dentro de «Publicar una versión» la sección del CHANGELOG, «Antes de actualizar», el fallo antes de publicar y el comando local. También comprueba que ya no aparece «notas generadas».

## Tasks
- T1..T8: [x]. T7 (prueba manual) tiene la salida pegada en `progress/impl_release-notes-from-changelog.md`.

## Checkpoints
- C1: [x] harness en verde; una sola feature activa (#113 `in_progress`); rama `feat/release-notes-from-changelog`.
- C2: [x] spec completo; EARS con un `DEBE`/`NO DEBE` por requirement; la tabla cubre los 4 acceptance; tasks `[x]`; he abierto y leído los tests de R1–R13.
- C3: [x] el diff solo toca los 6 archivos de la tabla de `design.md`, además de `tasks.md`, `progress/current.md` y el informe. No hay refactors ajenos.
- C4: [x] no aplica a API, BD ni web. El script sigue el patrón de `android-version.mjs` (ESM, solo builtins `node:`), como fija el diseño.
- C5: [x] sin `any`/`@ts-ignore`, `console.log` de depuración ni TODOs. El `console.error('::error::…')` es el mensaje de error que pide el spec.
- C6: [x] he ejecutado `pnpm harness --full` y está en verde (lint, typecheck y todos los tests; api 872, web 1060). Los tests afirman resultados exactos. No hay BD ni UI, así que no aplican SQLite ni capturas.
- C7: [x] el informe del implementer tiene archivos, mapa R→test, la salida de T7 y la del harness; `progress/current.md` refleja la sesión. `docs/PLAN.md` no cambia (no cierra fase ni cambia decisiones).

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- El trigger es `tags: ['v*.*.*']`, que también casa con `v1.0.0-rc.1`. Con este cambio, un tag así hace fallar el job `notes` y **ya no se publica la imagen**, cuando antes sí se publicaba. Es coherente con la decisión 1 del diseño y con que `android-version.mjs` tampoco acepta pre-releases, pero hay que tenerlo en cuenta si algún día se etiquetan RCs.
- La reescritura de enlaces (`/\]\(([^)\s]+)\)/`) no trata enlaces con título (`](ruta "t")`) ni rutas con paréntesis, y también reescribiría un `](ruta)` dentro de un bloque de código. El CHANGELOG actual no tiene ninguno de estos casos.
- Una línea `[x]: url` en mitad de una sección cortaría las notas en ese punto. Es el comportamiento que fija el diseño (paso 3), y en el CHANGELOG solo aparecen al final.
- La primera ejecución real del workflow será al etiquetar v0.5.0 (riesgo ya recogido en `design.md`).

## Cambios requeridos
Ninguno.
