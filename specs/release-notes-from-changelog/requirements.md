# Requirements — release-notes-from-changelog

Términos:

- «Script»: `apps/mobile/scripts/release-notes.mjs`, que exporta `releaseNotes(changelog, tag, options)` y se puede ejecutar como CLI (design › Script).
- «Sección de la versión»: en `CHANGELOG.md`, las líneas que siguen a la cabecera `## [X.Y.Z]` (con o sin ` - <fecha>`), hasta la siguiente línea que empieza por `## ` o hasta las definiciones de enlaces del final (`[…]: <url>`). La cabecera no se incluye.
- «Workflow»: `.github/workflows/release.yml`.

## Extracción

## R1
CUANDO se llama a `releaseNotes` con un `CHANGELOG.md` y un tag `vX.Y.Z` cuya versión tiene sección, el sistema DEBE devolver la sección de la versión sin la cabecera y sin líneas en blanco al principio ni al final.

## R2
CUANDO se extrae la sección `0.4.0` del `CHANGELOG.md` del repositorio, el sistema DEBE devolver su apartado `### Antes de actualizar` completo, con sus dos avisos.

## R3
CUANDO la sección de la versión es la última del fichero, el sistema NO DEBE incluir en las notas las definiciones de enlaces del final (`[Unreleased]: …`, `[0.1.0]: …`).

## R4
SI el `CHANGELOG.md` no tiene cabecera `## [X.Y.Z]` para la versión del tag ENTONCES el sistema DEBE lanzar un error cuyo mensaje nombra la versión y `CHANGELOG.md`.

## R5
SI la sección de la versión existe pero queda vacía tras recortar las líneas en blanco ENTONCES el sistema DEBE lanzar un error cuyo mensaje nombra la versión.

## R6
SI el tag no tiene la forma `v<major>.<minor>.<patch>` ENTONCES el sistema DEBE lanzar un error cuyo mensaje incluye el tag.

## R7
DONDE se pasa `repository` (`owner/repo`), el sistema DEBE reescribir los enlaces Markdown relativos de la sección (p. ej. `](docs/self-hosting.md#copia-del-volumen-data)`) a `https://github.com/<repository>/blob/<tag>/<ruta>`, sin tocar los enlaces absolutos (`http…`, `mailto:`) ni los que empiezan por `#`.

## CLI

## R8
CUANDO se ejecuta `node apps/mobile/scripts/release-notes.mjs vX.Y.Z` con sección para esa versión, el sistema DEBE escribir las notas en stdout y terminar con código 0, leyendo el `CHANGELOG.md` de la raíz del repositorio y usando `GITHUB_REPOSITORY` como `repository` si está definida.

## R9
SI el CLI no puede extraer las notas (R4–R6) ENTONCES el sistema DEBE escribir en stderr una línea `::error::<mensaje>`, no escribir nada en stdout y terminar con código distinto de 0.

## Workflow

## R10
CUANDO se empuja un tag `vX.Y.Z`, el workflow DEBE ejecutar el script en un job `notes` del que dependen (`needs`) los jobs `image` y `android`, de modo que sin sección de la versión no se publica ni la imagen ni la APK.

## R11
CUANDO el job `android` crea la GitHub Release del tag, el workflow DEBE pasarle como notas la salida del script (`--notes-file`) y NO usar `--generate-notes`.

## R12
SI la GitHub Release del tag ya existe (`gh release view`) ENTONCES el workflow DEBE sustituir sus notas por la salida del script (`gh release edit --notes-file`) antes de subir la APK.

## Documentación

## R13
La sección «Publicar una versión» de `docs/mobile.md` DEBE explicar que las notas salen de la sección del CHANGELOG, que sin ella el workflow falla, y el comando para generarlas en local (`node apps/mobile/scripts/release-notes.mjs vX.Y.Z`).

## Trazabilidad con el acceptance

| Acceptance | Requirements |
|---|---|
| Al publicar un tag vX.Y.Z, la GitHub Release usa como notas la sección [X.Y.Z] de CHANGELOG.md, incluido su apartado «Antes de actualizar» si lo tiene | R1, R2, R3, R7, R8, R11, R12 |
| Si el CHANGELOG no tiene sección para la versión del tag, el workflow falla con un mensaje claro en vez de publicar notas vacías | R4, R5, R6, R9, R10 |
| La extracción de la sección está cubierta por un test o se puede probar en local con un comando documentado | R1–R9 (tests), R13 |
| pnpm harness --full pasa en verde | última task de `tasks.md` |
