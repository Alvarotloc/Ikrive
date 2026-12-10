# Tasks — release-notes-from-changelog

- [ ] T1 — Crear `apps/mobile/scripts/release-notes.mjs` con `releaseNotes(changelog, tag, { repository })` y el CLI (design › Script). Cubre: R1, R3, R4, R5, R6, R7, R8, R9.
- [ ] T2 — Tests de la función en `apps/mobile/test/release-notes.test.mjs`:
  - `returns the section of the tag version without its heading` (R1)
  - `keeps the «Antes de actualizar» section of 0.4.0` con el `CHANGELOG.md` real (R2)
  - `stops before the link definitions after the last section` (R3)
  - `fails when the changelog has no section for the version` (R4; incluye que `0.4.0` no casa con `10.4.0` ni `0.4.0-rc.1`)
  - `fails when the section is empty` (R5)
  - `rejects tags that are not v<major>.<minor>.<patch>` (R6)
  - `rewrites relative links to the tag blob when a repository is given` (R7; absolutos, `mailto:` y `#ancla` intactos; sin `repository` no cambia nada)

  Cubre: R1, R2, R3, R4, R5, R6, R7.
- [ ] T3 — Tests del CLI en `apps/mobile/test/release-notes.test.mjs` con `spawnSync`:
  - `cli prints the notes of the tag` (`v0.4.0`, exit 0, con `GITHUB_REPOSITORY`) (R8)
  - `cli prints a GitHub error and nothing on stdout when the section is missing` (`v0.0.1`) (R9)

  Cubre: R8, R9.
- [ ] T4 — `.github/workflows/release.yml`: job `notes` (checkout + setup-node con los mismos pins, ejecuta el script), `needs: notes` en `image` y `android`, y el paso «Upload to the GitHub Release» con `--notes-file`, `gh release edit` si existe y sin `--generate-notes` (design › Workflow). Cubre: R10, R11, R12.
- [ ] T5 — Tests en `apps/mobile/test/release-workflow.test.mjs`:
  - `checks the changelog section before publishing anything` (R10)
  - `uses the changelog section as release notes` (R11)
  - `replaces the notes of an existing release` (R12)
  - Ajustar `uploads the APK and its sha256 to the tag release` si su regex de `gh release view … || gh release create` deja de casar.

  Cubre: R10, R11, R12.
- [ ] T6 — `docs/mobile.md` › «Publicar una versión»: notas desde la sección del CHANGELOG (sustituye «notas generadas»), fallo si falta, y el comando local `node apps/mobile/scripts/release-notes.mjs vX.Y.Z`. Test `documents how release notes come from the changelog` en `apps/mobile/test/docs.test.mjs`. Cubre: R13.
- [ ] T7 — Comprobar a mano en local `node apps/mobile/scripts/release-notes.mjs v0.4.0` y `GITHUB_REPOSITORY=alvarotloc/ikrive node apps/mobile/scripts/release-notes.mjs v0.4.0` (salida igual a la sección 0.4.0, con enlaces absolutos en el segundo) y `… v9.9.9` (error y exit ≠ 0); pegar el resultado en `progress/impl_release-notes-from-changelog.md`. Cubre: R2, R7, R8, R9.
- [ ] T8 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_release-notes-from-changelog.md`. Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, R13.
