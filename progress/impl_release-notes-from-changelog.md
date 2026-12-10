# Implementación — release-notes-from-changelog (#113)

Rama `feat/release-notes-from-changelog`. Sin commits (los hace el leader tras Gate 2).

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `apps/mobile/scripts/release-notes.mjs` | **Nuevo.** `releaseNotes(changelog, tag, { repository })`: valida el tag `vX.Y.Z`, busca `## [X.Y.Z]` (versión escapada, seguida de espacio o fin de línea), toma las líneas hasta el siguiente `## ` o una definición de enlace `[…]: url`, recorta líneas en blanco, falla si queda vacía y, con `repository`, reescribe `](ruta)` relativos a `https://github.com/<repo>/blob/<tag>/<ruta>` (respeta `#…`, `/…` y esquemas). CLI: lee `../../../CHANGELOG.md` relativo al script, usa `GITHUB_REPOSITORY`, escribe en stdout o `::error::<mensaje>` en stderr con `exitCode = 1`. Mismo patrón ESM/`node:` que `android-version.mjs`. |
| `apps/mobile/test/release-notes.test.mjs` | **Nuevo.** 7 tests de la función (fixtures en línea + `CHANGELOG.md` real para 0.4.0) y 2 del CLI con `spawnSync` (se elimina `GITHUB_REPOSITORY` del entorno heredado para que el caso «sin repo» sea determinista). |
| `.github/workflows/release.yml` | Job nuevo `notes` (checkout + setup-node con los mismos pins y `.nvmrc`, sin cache ni install; ejecuta el script con `> /dev/null`). `needs: notes` en `image` y `android`. Paso «Upload to the GitHub Release»: genera `$RUNNER_TEMP/notes.md` con el script; si la release existe `gh release edit --notes-file`, si no `gh release create --verify-tag --title --notes-file`; `--generate-notes` eliminado. |
| `apps/mobile/test/release-workflow.test.mjs` | 3 tests nuevos (`checks the changelog section before publishing anything`, `uses the changelog section as release notes`, `replaces the notes of an existing release`). Ajustada la regex de `uploads the APK and its sha256 to the tag release` al nuevo `if gh release view … else gh release create … fi`. |
| `docs/mobile.md` | «Publicar una versión»: quitado «con notas generadas»; subsección nueva «Notas de la release» (sección del CHANGELOG con «Antes de actualizar», enlaces relativos al tag, sustitución de notas existentes, fallo antes de publicar imagen y APK si falta la sección o está vacía, y comandos locales con y sin `GITHUB_REPOSITORY`). |
| `apps/mobile/test/docs.test.mjs` | Test `documents how release notes come from the changelog`. |
| `specs/release-notes-from-changelog/tasks.md` | T1–T8 marcadas. |
| `progress/current.md` | Bitácora. |

## Trazabilidad

| Req | Archivo › test |
|---|---|
| R1 | `apps/mobile/test/release-notes.test.mjs` › `returns the section of the tag version without its heading` |
| R2 | `apps/mobile/test/release-notes.test.mjs` › `keeps the «Antes de actualizar» section of 0.4.0` |
| R3 | `apps/mobile/test/release-notes.test.mjs` › `stops before the link definitions after the last section` |
| R4 | `apps/mobile/test/release-notes.test.mjs` › `fails when the changelog has no section for the version` (incluye `10.4.0` y `0.4.0-rc.1`) |
| R5 | `apps/mobile/test/release-notes.test.mjs` › `fails when the section is empty` |
| R6 | `apps/mobile/test/release-notes.test.mjs` › `rejects tags that are not v<major>.<minor>.<patch>` |
| R7 | `apps/mobile/test/release-notes.test.mjs` › `rewrites relative links to the tag blob when a repository is given` |
| R8 | `apps/mobile/test/release-notes.test.mjs` › `cli prints the notes of the tag` |
| R9 | `apps/mobile/test/release-notes.test.mjs` › `cli prints a GitHub error and nothing on stdout when the section is missing` |
| R10 | `apps/mobile/test/release-workflow.test.mjs` › `checks the changelog section before publishing anything` |
| R11 | `apps/mobile/test/release-workflow.test.mjs` › `uses the changelog section as release notes` (+ `uploads the APK and its sha256 to the tag release`) |
| R12 | `apps/mobile/test/release-workflow.test.mjs` › `replaces the notes of an existing release` |
| R13 | `apps/mobile/test/docs.test.mjs` › `documents how release notes come from the changelog` |

Además `actions-pinning.test.mjs` sigue en verde con los pins del job `notes`, y el YAML se carga con `yaml.safe_load` (jobs `notes`, `image`, `android`; `needs: notes` en los dos últimos).

## T7 — prueba manual del CLI

```
$ node apps/mobile/scripts/release-notes.mjs v0.4.0 > local.md; echo $?
0
# local.md == líneas 17–72 de CHANGELOG.md (diff vacío): empieza por el resumen de 0.4.0,
# sigue con «### Antes de actualizar» y sus dos avisos, y acaba en el último punto de «### Fixed».

$ cd /tmp && GITHUB_REPOSITORY=alvarotloc/ikrive node <repo>/apps/mobile/scripts/release-notes.mjs v0.4.0 > gh.md; echo $?
0
# diff local.md gh.md: solo cambian los 3 enlaces relativos, p. ej.
# (docs/self-hosting.md#copia-del-volumen-data)
#   -> (https://github.com/alvarotloc/ikrive/blob/v0.4.0/docs/self-hosting.md#copia-del-volumen-data)
# (docs/self-hosting.md#inicio-de-sesión-con-oidc-sso) -> ídem con blob/v0.4.0
# Funciona también desde otro directorio de trabajo.

$ node apps/mobile/scripts/release-notes.mjs v9.9.9 > err.out; echo $?
::error::CHANGELOG.md has no section [9.9.9]
1
# err.out: 0 bytes
```

## `pnpm harness --full`

```
[OK]    129 features: 112 done, 16 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #113 release-notes-from-changelog (in_progress)
[OK]    Rama actual: feat/release-notes-from-changelog
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e test:            Tests 6 passed (6)
apps/mobile test:    tests 45, pass 45, fail 0
packages/shared test: Tests 368 passed (368)
packages/db test:     Tests 3 passed (3)
apps/api test:        Tests 872 passed (872)
apps/web test:        Tests 1060 passed (1060)
[OK]    pnpm test
[OK]    Arnés en verde.
```

La primera pasada falló en lint (nombre `escape` sombreaba el global → renombrado a `escapeRegExp`; formato de dos líneas largas en los tests → `biome format --write`). La segunda, en verde.

## Desviaciones del spec

Ninguna. Notas menores dentro del diseño:

- El job `notes` lleva un comentario de una línea explicando su función; el paso de subida, otro sobre de dónde salen las notas.
- Sin UI: no aplican capturas.
- Pendiente fuera del alcance local: la primera ejecución real del workflow será al etiquetar v0.5.0 (riesgo ya señalado en `design.md`).
