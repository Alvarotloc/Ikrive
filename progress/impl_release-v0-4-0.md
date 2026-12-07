# Implementación: #93 release-v0-4-0

`sdd: false`, sin spec: guía = `acceptance` y `description` de #93. Modelo: #83 `release-v0-3-0` (tag `v0.3.0`, `progress/impl_release-v0-3-0.md`). Sin commits ni tag. Sin pruebas manuales ni builds (las del APK ya están en `progress/current.md`; la de OIDC la hace el humano).

## Cambios por archivo

- `CHANGELOG.md`: `## [0.4.0] - 2026-12-04` encima de `[0.3.0]`; `[Unreleased]` vacío. Fuentes: `git log --first-parent v0.3.0..main` (PR #83–#113 de GitHub) y `progress/history.md` desde #84, contrastado con specs, `es.json` y código.
  - **Antes de actualizar** (sección propia al principio, para que se vea en las notas): (1) un zip de v0.4.0 importado en una instancia con v0.3.0 o anterior pierde sin aviso los otros gastos y los documentos con sus archivos; no se soporta volver atrás. (2) Quien desplegó `main` con OIDC: la migración `0015_dedupe_accounts` borra todas las vinculaciones de una identidad repetida en usuarios distintos (R4 de `specs/oidc-account-unique`), no se puede deshacer, copia de `/data` antes de actualizar.
  - **Added**: Importar desde otras apps (#84, #85, #86, gastos por CSV de #87), Otros gastos (#87, #88), Documentos con caducidad (#89, #90), OIDC (#91, #100, #92; #108 sin entrada propia, no hubo release con OIDC), Proyecto (README en inglés, `SECURITY.md`, código de conducta, plantillas: PR #86, #87, #94 de GitHub).
  - **Changed**: gastos y documentos en el zip (#87, #89); import estricto (#98); `/api/auth/verify-password` cerrada (#107); dependencias parcheadas (PR #90, #106, #108 de GitHub).
  - **Fixed**: límite de la API con otras grafías y consola de auth escapada (#101); HEAD de los informes (#103); 400 en vez de 500 con host no válido (#91); decimales en enteros (#99); precio calculado > máximo (#109) y que redondea a 0 (#110) (las tres entradas que ya había en `[Unreleased]`, sin cambios de texto salvo su sitio); listados alineados (#97).
  - Fuera, como en v0.3.0: harness, tests (#94, #95, #96, #102, #104), dependabot de Actions.
  - Enlaces: `[Unreleased]` → `compare/v0.4.0...HEAD`; nuevo `[0.4.0]` → `compare/v0.3.0...v0.4.0`.
- `package.json` raíz, `apps/api`, `apps/web`, `apps/mobile`, `packages/db`, `packages/shared`, `e2e`: `"version": "0.4.0"` (los 7 de `git ls-files`).
- `docs/PLAN.md`: fase 9 `✅ Hecha` (fase 10 sin tocar); «Pendientes conocidos» menciona también la APK de `release.yml`; Stack › Auth ya no dice «OIDC como plugin futuro»; modelo de datos con `expenses`, `vehicle_documents` y `entity_type` de adjuntos, y el rótulo «Pendientes:» (desactualizado desde la fase 3) pasa a «Añadidas en las fases siguientes:»; fase 9 con #96, #97, #109/#110 y frase de cierre.
- `README.md` y `README.es.md`: estado v0.4.0; viñetas de otros gastos, documentos, import CSV y SSO; enlace a la sección OIDC de la guía; roadmap v0.4.0 `[x]`.
- `docs/mobile.md`: modo local con otros gastos, documentos y sus archivos, import de CSV (con el tiempo medido en la prueba manual, citado como prueba concreta), avisos de documentos, export con gastos/documentos, «Qué no está» y «Limitaciones» precisan «import de un zip»; cámara y recuperación también en documentos (R17–R19 de `vehicle-documents-web`); calendario del teléfono también en documentos.
- `docs/self-hosting.md`: ejemplos `0.4.0`/`:0.4` y `v0.4.0`; contenido del zip con gastos y documentos; import rechazado entero si un dato incumple los límites (#98); aviso de no importar en versiones anteriores a v0.4.0; puntero al import de CSV.
- `progress/current.md`: línea en la bitácora.

## Trazabilidad acceptance → verificación

| Acceptance | Dónde |
|---|---|
| A1 `[0.4.0]` con fecha, `[Unreleased]` vacío | `CHANGELOG.md` l. 7–9 |
| A2 versión 0.4.0 en todos los `package.json` | 7 ficheros; `git ls-files \| grep package.json$ \| xargs grep '"version"'` |
| A3 PLAN fase 9 hecha; README con las funciones nuevas | `docs/PLAN.md:47`; `README.md`/`README.es.md` (viñetas, estado, roadmap) |
| A4 aviso del zip en versiones anteriores | `CHANGELOG.md` › 0.4.0 › Antes de actualizar (1); también `docs/self-hosting.md` › Export e import |
| A5 aviso de la migración OIDC y copia | `CHANGELOG.md` › 0.4.0 › Antes de actualizar (2) |
| A6 `pnpm harness --full` | ver abajo |
| A7, A8, A10 pruebas en el APK | hechas antes de esta tarea, `progress/current.md` |
| A9 prueba OIDC con IdP real | **pendiente, la hace el humano** |

## Verificación

`pnpm harness --full` (una sola ejecución): exit 0, «[OK] Arnés en verde». Lint y typecheck OK; tests: shared 362, db 3, api 870, web 1014, mobile 32, e2e unitarios 6.

## Desviaciones

- Sección `### Antes de actualizar` en `[0.4.0]`, fuera de Added/Changed/Fixed: los dos avisos tienen que leerse antes de actualizar, no perderse entre los cambios.
- `docs/PLAN.md`: además del estado, retoques de afirmaciones desactualizadas (Auth, modelo de datos, release.yml), por «sin afirmaciones desactualizadas».

## Avisos para el leader

1. **Las notas de la GitHub Release no salen del CHANGELOG.** `release.yml` crea la release con `gh release create … --generate-notes` (lista de PR); la de v0.3.0 es solo eso. Así, los avisos A4 y A5 **no aparecerán** en la release salvo que se editen a mano. No he tocado el workflow (fuera del alcance). Propuesta tras empujar el tag y terminar el job `android`: extraer la sección y ponerla como notas, por ejemplo
   `awk '/^## \[0.4.0\]/{f=1;next} /^## \[/{f=0} f' CHANGELOG.md > notes.md && gh release edit v0.4.0 --notes-file notes.md`
   (o anteponerla a las notas generadas). Alternativa duradera: feature aparte para que el workflow use la sección del CHANGELOG.
2. Fecha `[0.4.0]`: 2026-12-04; ajústala si el tag sale otro día.
3. #84 anotó «formatos no probados con exports reales: pendiente antes de v0.4.0». La prueba del APK usó «un CSV de Fuelio pequeño» y no consta si era un export real; el CHANGELOG no afirma que se haya probado con exports reales.
4. La tarjeta de Ajustes del import CSV (`csvImport.settingsCard.description`) no menciona los gastos, aunque #87 los importa. Es UI, fuera de esta feature; el CHANGELOG sí los incluye.
5. El aviso OIDC dice que los usuarios afectados «dejan de poder entrar con esa identidad»; qué pasa en el siguiente login OIDC de esa identidad (vinculación por email, alta nueva) no lo he verificado y no se afirma.
6. El log del arnés lo guardé en `/tmp/claude-1000/s/186334185016/scratchpad/harness1.log`, directamente en el scratchpad y no en un subdirectorio `mktemp -d`.
