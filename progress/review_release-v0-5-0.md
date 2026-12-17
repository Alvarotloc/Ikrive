# Review — #122 release-v0-5-0

**Veredicto:** APPROVED

`sdd: false`, sin spec: se juzga contra los `acceptance`, `CONTRIBUTING.md`, `docs/` y `CHECKPOINTS.md`. Diff revisado: árbol de trabajo sin commitear (`main...HEAD` está vacío).

## Acceptance ↔ evidencia

- [x] **`[0.5.0]` con fecha y `[Unreleased]` vacío.** `[0.5.0] - 2026-12-17`; enlaces del final correctos (`v0.5.0...HEAD` y `v0.4.0...v0.5.0`).
  - Comparado con `git show main:CHANGELOG.md`: no se pierde nada relevante para el usuario. Solo desaparece un detalle interno (la especificación se genera de los mismos esquemas que validan).
  - Comparado con los commits de `v0.4.0..main`: se añaden los dos cambios que faltaban, el borde del botón de acento (`afb380a`) y las dependencias (`d8de249`). Solo queda fuera un cambio de textos de la tarjeta de importar CSV (`df2f127`, ver Avisos).
  - Contrastado con el código: límites 1–120 meses, 24 por ejecución y 1–365 días; retención 7; categoría por tipo de documento; aviso a los administradores si falla la copia; rutas excluidas de OpenAPI; tokens rechazados en admin, cuenta y gestión de tokens.
- [x] **`0.5.0` en los `package.json`.** Los 7 que hay en git. Ni el lockfile ni `build.gradle` llevan la versión de la app.
- [x] **`docs/PLAN.md` y README.** Fase 10 hecha en la tabla y en su sección. Los dos README dicen lo mismo en funciones, estado, jobs y roadmap.
- [x] **«Antes de actualizar».** Los tres puntos son ciertos:
  1. App v0.5.0 con servidor v0.4.0: el `expenseSchema` del tag no tiene `recurrenceMonths` ni `nextRecurrenceDate` y es el esquema de respuesta de la ruta; `api-client.ts` no valida ni rellena. En `expenses-section.tsx`, `undefined !== null` entra y llama a `format.date(undefined)`, que falla en `iso.slice` (`lib/format.ts`). `ExpensesSection` se pinta en la ficha y el error sube al `errorComponent` de `_app.tsx`. Comprobado leyendo el código, no ejecutando esa combinación.
  2. Zip de v0.5.0 en v0.4.0: `DATA_EXPORT_FORMAT_VERSION` es 1 en ambos y el `expenseExportSchema` del tag no es estricto, así que descarta los campos de recurrencia sin error.
  3. Planes que pasan a «Próximo»: `soonByEstimate` es nuevo en `computeScheduleDue`.
  - No falta ningún otro punto: las migraciones 0017 y 0018 solo añaden una tabla y tres columnas que admiten null, y las variables nuevas (`BACKUP_CRON`, `BACKUP_RETENTION`) son opcionales.
- [x] **`pnpm harness --full` en verde.** Ejecución del leader (`harness.log`), terminada: lint (732 ficheros), typecheck y tests OK, entre ellos db 3, api 955 y web 1172. Desde entonces solo ha cambiado `progress/current.md`. No la he repetido: no había motivo.
- [x] **Prueba manual en el APK.** Hecha por el leader y descrita en `progress/current.md`. He leído sus copias de la base (`s1.db` a `s5-2.db`), que coinciden: serie del 2026-10-17, una sola copia del 2026-12-17, ninguna de noviembre, y un aviso `expense_recurring_created` y otro `schedule_due_soon` que no se duplican al reabrir.

## Otras comprobaciones

- `node apps/mobile/scripts/release-notes.mjs v0.5.0`: imprime la sección completa, del resumen al último punto de Changed. Con `GITHUB_REPOSITORY` termina con código 0 y los enlaces apuntan al tag `v0.5.0`.
- Enlaces relativos y anclas de los README, `CHANGELOG.md`, `docs/mobile.md`, `docs/self-hosting.md`, `docs/api.md` y `docs/PLAN.md`: comprobados con un script, todos existen.
- `docs/self-hosting.md`: `/api/docs` y `/api/openapi.json` son públicas en el código, como dice ahora la guía.
- `docs/mobile.md`: los gastos recurrentes locales se generan con la revisión de la bandeja (`local/notifications.ts`), y los 3 s del import coinciden con el CHANGELOG.
- Placeholder de la plantilla de issues: `0.5.0`.

## Tasks

- No aplica (sin `tasks.md`). En `progress/current.md` solo queda abierto el paso de harness y reviewer.

## Checkpoints

- C1: [x] harness en verde, una sola feature activa, rama correcta
- C2: [x] no aplica (`sdd: false`); los `acceptance` están cubiertos arriba
- C3: [x] solo versión y documentación; los arreglos en `docs/` corrigen datos desfasados de esta versión
- C4: [x] no aplica, sin cambios de código
- C5: [x] no aplica, sin cambios de código
- C6: [x] `pnpm harness --full` en verde; sin tests nuevos ni cambios de UI en el diff
- C7: [x] `impl_release-v0-5-0.md`, `current.md` y `PLAN.md` al día

## Hallazgos

Ninguno que bloquee.

## Avisos para el humano (no bloquean)

- El fallo de la app v0.5.0 contra un servidor v0.4.0 se puede evitar tratando `undefined` como `null` en `expenses-section.tsx`. Documentarlo cumple el `acceptance`; si se arregla antes del tag, hay que cambiar ese punto del CHANGELOG.
- Con el orden recomendado (servidor primero), una app v0.4.0 no conoce los tipos de aviso `expense_recurring_created` y `backup_failed`, y la campana mostraría la clave de traducción en vez del texto hasta actualizar la app. Deducido del código de v0.4.0, no probado.
- El CHANGELOG no menciona el cambio de textos de la tarjeta de importar CSV (`df2f127`). Es menor y se dejó fuera a propósito.
- Las capturas del README son del 6 de noviembre y no muestran los cambios de UI posteriores. `CONTRIBUTING.md` pide regenerarlas cuando cambia la UI (`pnpm screenshots`); ya pasaba antes de esta feature.
- E2E, Docker y la compilación de release de Android no se han ejecutado en esta revisión.

## Cambios requeridos

Ninguno.
