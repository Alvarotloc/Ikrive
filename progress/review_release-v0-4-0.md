# Review — #93 release-v0-4-0

**Veredicto:** APPROVED

`sdd: false`, sin spec: revisado contra `description` y `acceptance` de #93 en `feature_list.json`, `CONTRIBUTING.md`, `docs/` y `CHECKPOINTS.md`. Diff revisado entero: `git diff main...HEAD` (solo el commit de arranque del leader: `docs/PLAN.md` fase 10 y `feature_list.json`) + cambios sin commitear (CHANGELOG, READMEs, 7 `package.json`, `docs/PLAN.md`, `docs/mobile.md`, `docs/self-hosting.md`, `progress/current.md`) + `progress/impl_release-v0-4-0.md` sin trackear.

## Trazabilidad acceptance ↔ verificación

- A1 `[0.4.0]` con fecha y `[Unreleased]` vacío: [x] `CHANGELOG.md` › `## [0.4.0] - 2026-12-04`, `[Unreleased]` sin contenido; enlaces `[Unreleased]` → `v0.4.0...HEAD` y `[0.4.0]` → `v0.3.0...v0.4.0` correctos.
- A2 versión 0.4.0 en todos los `package.json`: [x] los 7 de `git ls-files` (`package.json`, `apps/{api,web,mobile}`, `packages/{db,shared}`, `e2e`) en `0.4.0`. La versión del APK sale del tag (`scripts/android-version.mjs`) y la de la imagen de `--build-arg VERSION`: nada más que subir.
- A3 PLAN fase 9 hecha y README con funciones nuevas: [x] `docs/PLAN.md:47` `✅ Hecha`; `README.md` y `README.es.md` con viñetas de otros gastos, documentos, import CSV y SSO, estado v0.4.0 y roadmap `[x]`.
- A4 aviso del zip en versiones anteriores: [x] en `CHANGELOG.md` › 0.4.0 › «Antes de actualizar» (1) y en `docs/self-hosting.md` › Export e import. Comprobado que es cierto: el esquema de v0.3.0 (`git show v0.3.0:packages/shared/src/schemas/data-export.ts`) usa `z.object` sin `strict`, así que `expenses` y `documents` se descartan en silencio. Ver aviso 1 sobre las notas de la GitHub Release.
- A5 aviso de la migración OIDC y copia: [x] `CHANGELOG.md` › «Antes de actualizar» (2). Contrastado con `packages/db/migrations/0015_dedupe_accounts.sql` y R4 de `specs/oidc-account-unique`: borra todas las filas no `credential` repetidas en usuarios distintos, sin tocar usuarios; lo afirmado coincide. Ver aviso 1.
- A6 `pnpm harness --full`: [x] ejecutado una vez por el reviewer, exit 0, «Arnés en verde» (api 870, web 1014; log en `/tmp/claude-1000/s/186334185016/scratchpad/review-GORpz5/harness.log`).
- A7 APK import CSV (#86): [x] documentada en `progress/current.md` (selector desde Descargas, vista previa e import en local, CSV de 4,9 MiB sin bloqueo).
- A8 APK documentos (#90): [x] documentada en `progress/current.md` (Hacer foto en alta, renovación y Archivos; recuperación con `am kill`; calendario del teléfono).
- A9 login OIDC con IdP real, HTTPS, navegador y APK: [ ] **pendiente, la hace el humano.** No se cuenta como fallo de implementación, pero #93 no puede cerrarse (ni etiquetarse v0.4.0) sin ella.
- A10 APK migraciones de account (#108): [x] documentada en `progress/current.md` (13 → 17 migraciones, índice creado, datos idénticos; límite anotado: `account` vacía).

## Cobertura del CHANGELOG frente a `git log v0.3.0..HEAD` y `progress/history.md`

Las 31 PR de GitHub (#83–#113) y las 25 entradas de `history.md` desde #84 tienen su sitio o se omiten con criterio (harness, tests #94/#95/#96/#102/#104, dependabot de Actions), igual que en v0.3.0:
- Added: #84/#85/#86 (+ gastos de #87), #87/#88, #89/#90, #91/#100/#92, ficheros de comunidad (PR #86 `SECURITY.md`, PR #87 plantillas de issues, PR #94 código de conducta y plantilla de PR).
- Changed: zip con gastos y documentos (#87, #89), import estricto (#98), `/verify-password` cerrada (#107), dependencias (PR #90, #106, #108).
- Fixed: #101, #103, 400 con host inválido (#91), #99, #109, #110, #97.

Afirmaciones verificadas en código: `warnDays` por defecto 30 (`packages/shared/src/schemas/documents.ts:14`); 50 motivos (`CSV_ISSUES_LIMIT`, `apps/web/src/features/csv-import/wizard.ts:99`); avisos de documentos en `runReminders` del servidor (canales incluidos); «Abrir la app» y «Importar desde otra app» en `es.json`; Zitadel citado en `docs/self-hosting.md:81`. No he encontrado afirmaciones sin constancia; el implementer no afirma pruebas con exports reales (aviso 3 de su informe).

## Tasks

- No hay `tasks.md` (`sdd: false`). Los pasos 1–5 del plan de `progress/current.md` están hechos; el 6 (pruebas manuales) solo tiene pendiente OIDC.

## Checkpoints

- C1: [x] `pnpm harness` verde; una sola feature activa (#93 `in_progress`); rama `feat/release-v0-4-0`.
- C2: [x] N/A (`sdd: false`, sin spec); acceptance trazados arriba.
- C3: [x] solo CHANGELOG, versiones y docs; nada de código ni de otras features.
- C4: [x] N/A (sin código, sin BD, sin UI).
- C5: [x] N/A (sin código).
- C6: [x] `pnpm harness --full` en verde; sin tests nuevos ni UI (no aplican capturas).
- C7: [x] `progress/impl_release-v0-4-0.md` con archivos, trazabilidad y verificación; `progress/current.md` describe la sesión; `docs/PLAN.md` marca la fase 9 cerrada.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. **Las notas de la GitHub Release no incluirán los avisos A4 y A5.** `.github/workflows/release.yml:108` crea la release con `gh release create "$TAG" --verify-tag --title "$TAG" --generate-notes`, que solo lista PR. Los dos avisos están en el CHANGELOG, pero A4 y A5 hablan de «las notas de la release»: tras empujar el tag y terminar el job `android`, hay que editar la release a mano (propuesta del implementer: extraer la sección `[0.4.0]` del CHANGELOG y `gh release edit v0.4.0 --notes-file …`, o anteponerla a las notas generadas). Arreglo duradero: feature aparte para que el workflow use la sección del CHANGELOG.
2. **Prueba OIDC pendiente (A9)** con IdP real por HTTPS, en navegador y en el APK, antes del merge/tag.
3. `.github/ISSUE_TEMPLATE/bug_report.yml:15` tiene `placeholder: 0.3.0`. Es un ejemplo, no una afirmación; se puede subir a `0.4.0` si se quiere coherencia (fuera de los `acceptance`).
4. CHANGELOG › Fixed (#101) dice que «los registros de la autenticación se escriben escapados y en una línea»; `history.md` (#101) anota dos `console` directos del adaptador de Better Auth que siguen sin escapar. La frase es fiel a lo que se cambió, pero no es absoluta.
5. La fecha `2026-12-04` del `[0.4.0]` debe ajustarse si el tag sale otro día.
6. La tarjeta de Ajustes del import CSV (`csvImport.settingsCard.description` en `es.json`/`en.json`) no menciona los otros gastos aunque se importan (ya señalado por el implementer; UI, fuera de esta feature).

## Cambios requeridos

Ninguno.
