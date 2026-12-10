# Design — release-notes-from-changelog

Hoy el job `android` de `release.yml` crea la GitHub Release con `gh release create … --generate-notes` (lista de PRs) solo si no existe. Las notas no traen el «Antes de actualizar» del CHANGELOG y hay que editarlas a mano tras el tag (#93). Esta feature extrae la sección de la versión del CHANGELOG con un script Node probado y la usa como cuerpo de la release.

No toca la API, la web, la BD ni la UI.

## Archivos

| Archivo | Cambio |
|---|---|
| `apps/mobile/scripts/release-notes.mjs` | **Nuevo.** Función pura + CLI, mismo patrón que `android-version.mjs` (ESM, solo `node:` builtins, bloque `if (process.argv[1] === fileURLToPath(import.meta.url))`). |
| `apps/mobile/test/release-notes.test.mjs` | **Nuevo.** `node:test`, corre con `pnpm --filter @ikrive/mobile test` (ya incluido en `pnpm test`). |
| `.github/workflows/release.yml` | Job nuevo `notes`; `needs: notes` en `image` y `android`; paso «Upload to the GitHub Release» con `--notes-file`. |
| `apps/mobile/test/release-workflow.test.mjs` | Tests nuevos sobre el YAML (mismo estilo: texto + regex) y ajuste del test `uploads the APK…` si su regex deja de casar. |
| `docs/mobile.md` | «Publicar una versión»: notas desde el CHANGELOG y comando local. |
| `apps/mobile/test/docs.test.mjs` | Test que comprueba que el comando está documentado. |

## Script

```js
/** Notas de la release del tag a partir del texto del CHANGELOG. Lanza Error si no hay sección o queda vacía. */
export function releaseNotes(changelog: string, tag: string, options?: { repository?: string }): string
```

Algoritmo (por líneas, sin dependencias de Markdown):

1. `tag` debe casar `/^v(\d+\.\d+\.\d+)$/`; si no, `Error('Not a v<major>.<minor>.<patch> tag: <tag>')` (R6). No se reutiliza `androidVersion`, que además limita minor/patch < 100: ese límite es de Android, no del CHANGELOG.
2. Busca la primera línea que casa `^## \[X\.Y\.Z\](\s|$)` (versión escapada). Si no hay: `Error('CHANGELOG.md has no section [X.Y.Z]')` (R4). `0.4.0` no casa con `0.4.0-rc.1` ni con `10.4.0`.
3. Toma las líneas siguientes hasta la primera que empieza por `## ` o casa `^\[[^\]]+\]:\s*\S+` (definición de enlace) (R3). Los `###`/`####` internos, incluido `### Antes de actualizar`, se conservan (R1, R2).
4. Recorta líneas en blanco al principio y al final; si no queda nada: `Error('CHANGELOG.md section [X.Y.Z] is empty')` (R5). Devuelve el texto con `\n` final.
5. Con `repository`, reescribe `](<ruta>)` cuando `<ruta>` no empieza por `#`, `/` ni un esquema (`[a-z][a-z0-9+.-]*:`) → `](https://github.com/<repository>/blob/<tag>/<ruta>)`, conservando el `#ancla` (R7). Los enlaces de referencia (`[x][y]`) no se usan en el CHANGELOG y quedan fuera.

CLI (R8, R9): `node apps/mobile/scripts/release-notes.mjs <tag>`.

- Lee `CHANGELOG.md` resuelto desde el propio script (`../../../CHANGELOG.md`), así funciona desde cualquier directorio.
- `repository = process.env.GITHUB_REPOSITORY` (en Actions siempre está; en local, si no está, los enlaces quedan relativos).
- Éxito: `process.stdout.write(notes)`. Error: `console.error('::error::' + message)` y `process.exitCode = 1`, sin stack (el `::error::` lo resalta GitHub en el resumen del job).

## Workflow

```yaml
jobs:
  notes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<sha> # v7.0.1        (mismo pin que el resto)
      - uses: actions/setup-node@<sha> # v7.2.0
        with: { node-version-file: .nvmrc }          # sin cache ni pnpm install: el script solo usa builtins
      - name: Check the CHANGELOG section of the tag
        run: node apps/mobile/scripts/release-notes.mjs "$GITHUB_REF_NAME" > /dev/null
  image:
    needs: notes
    …
  android:
    needs: notes
    …
      - name: Upload to the GitHub Release
        run: |
          node apps/mobile/scripts/release-notes.mjs "$TAG" > "$RUNNER_TEMP/notes.md"
          if gh release view "$TAG" > /dev/null 2>&1; then
            gh release edit "$TAG" --notes-file "$RUNNER_TEMP/notes.md"
          else
            gh release create "$TAG" --verify-tag --title "$TAG" --notes-file "$RUNNER_TEMP/notes.md"
          fi
          gh release upload "$TAG" "ikrive-$TAG.apk" "ikrive-$TAG.apk.sha256" --clobber
```

- **Paralelismo:** `image` y `android` siguen en paralelo entre sí; solo esperan al job `notes` (segundos). Solo `android` toca la release, así que no hay carrera entre jobs al crearla.
- **Release ya existente** (re-ejecución del job, o creada a mano antes): `gh release edit` deja las notas del CHANGELOG (R12). El título no se toca.
- El job `notes` hereda `permissions: contents: read` del nivel superior. `actions-pinning.test.mjs` ya exige los pins por SHA.
- `android` regenera las notas en vez de pasarlas por artefacto: el checkout es el mismo commit y evita `upload/download-artifact`.

## Tests

- `release-notes.test.mjs`: fixtures en línea (CHANGELOG mínimo con `[Unreleased]`, dos versiones, `###`/`####` y definiciones de enlaces) y el `CHANGELOG.md` real para `0.4.0` (R2). El CLI se prueba con `spawnSync(process.execPath, [script, tag])` y `env` con/sin `GITHUB_REPOSITORY`. El caso de error del CLI (R9) usa un tag sin sección como `v0.0.1`, sin tocar el CHANGELOG real.
- `release-workflow.test.mjs`: `notes` existe y ejecuta el script; `image` y `android` tienen `needs: notes`; el paso de subida usa `--notes-file`, `gh release edit` y no contiene `--generate-notes`.

## Alternativas descartadas

- **Script en `scripts/release/` en la raíz.** Es su sitio natural, pero `pnpm test` es `pnpm -r test` y no ejecuta tests de la raíz: habría que cablear un runner nuevo. `apps/mobile` ya tiene el precedente (`android-version.mjs`) y los tests de `release.yml`.
- **Acción de terceros** (p. ej. `ffurrer2/extract-release-notes`). Otra dependencia a fijar y revisar (CONTRIBUTING › acciones) y sin control del mensaje de error ni de los enlaces relativos.
- **`awk`/`sed` en el YAML.** No se puede probar en local ni con `node:test`, que es justo el tercer criterio.
- **Comprobar la sección solo en `android`.** La imagen se publicaría igualmente en GHCR con un tag sin CHANGELOG; el job `notes` para todo antes de publicar.

## Decisiones a validar

1. **Bloquear también la imagen.** `image` pasa a `needs: notes`: sin sección del CHANGELOG no se publica nada. El coste es ~15–30 s más de espera antes del build de la imagen.
2. **Sobrescribir notas existentes.** Si la release ya existe, sus notas se reemplazan por las del CHANGELOG (también si alguien las editó a mano). Para cambiar las notas se edita el CHANGELOG.
3. **Reescribir enlaces relativos (R7).** No lo pide el acceptance de forma literal, pero los avisos de «Antes de actualizar» de 0.4.0 enlazan a `docs/self-hosting.md#…`, que en la página de la release sería un enlace roto. Se apuntan al blob del tag. Si no se quiere, se retira R7 sin afectar al resto.
4. **Ubicación en `apps/mobile/scripts`** aunque las notas no son solo de la app (ver alternativas).

## Riesgos

- `release.yml` solo corre al etiquetar: el YAML se valida por tests de texto, no ejecutándolo. La primera prueba real es v0.5.0. Mitigación: el comando local reproduce exactamente lo que se publica.
- `gh release edit --notes-file` y `create --notes-file` existen en el `gh` preinstalado del runner; no se fija versión.

## Fuera de alcance

- Cambiar el título de la release, marcarla como pre-release o adjuntar más ficheros.
- Validar el formato del resto del CHANGELOG (fechas, enlaces de comparación del final).
- Reescribir las notas de releases ya publicadas (v0.1.0–v0.4.0).
