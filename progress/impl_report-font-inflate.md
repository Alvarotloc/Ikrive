# Implementación — report-font-inflate (#106)

Rama `feat/report-font-inflate`, sobre el commit `4ead97f` (spec). Sin commits: los hace el leader tras Gate 2.

## Cambios por archivo

### `packages/shared`

- `package.json` (+ `pnpm-lock.yaml`): `@fontsource/outfit` y `@fontsource/plus-jakarta-sans` `^5.3.0` en `devDependencies` (T4).
- **Nuevo** `src/sale-report-pdf/woff.ts`: `woffToSfnt(woff)` y `reportFontDataUrl(woff)` (T5). Cabecera sfnt (`flavor`, `numTables`, `searchRange`/`entrySelector`/`rangeShift`), directorio en el orden del WOFF, tablas descomprimidas con `unzlibSync` de fflate (o copiadas si `compLength === origLength`), alineadas a 4 bytes, checksums copiados. Lanza si la firma no es `wOFF`, si el directorio o una tabla están truncados, si `compLength > origLength`, si una tabla no se descomprime o si no da exactamente `origLength`. Base64 con `btoa` por trozos de 24 KiB (múltiplo de 3). Sin `Buffer` ni `node:*`.
- **Nuevo** `src/sale-report-pdf/woff.test.ts` (T6).
- `src/sale-report-pdf/index.ts`: exporta `woffToSfnt` y `reportFontDataUrl`.
- `src/sale-report-pdf/render.tsx` (T7): `ReportFontSource` → `(font) => string | Promise<string>`. `registerReportFonts` devuelve `Promise<void>`: resuelve las cuatro fuentes con `Promise.all` antes de `Font.register`; guarda la promesa en curso (dos informes a la vez no registran dos veces) y la olvida si falla, así que el siguiente informe lo reintenta. `renderSaleReportPdf` la espera.
- **Nuevo** `src/sale-report-pdf/render.test.ts`: test de la decisión 3 del design (ver Desviaciones).
- `src/domain/sale-report-fonts.ts`: solo JSDoc.

### `apps/api`

- `src/modules/reports/pdf/fonts.ts`: nuevo `createReportFontSource(read = readFileSync)` con `Map<file, dataUrl>`; `resolveReportFont` se queda (T8).
- `src/modules/reports/service.ts`: una instancia de `createReportFontSource()` por `createReportsService` (T8).
- `test/report-fonts.test.ts`: dos tests nuevos (T9).
- `test/reports.test.ts` (T3): helper `crossReport()` con la siembra del escenario cruzado (antes dentro de `matches the cross-mode sale report`), `beforeEach`/`afterEach` para el reloj, y el test nuevo `keeps the page count of the cross-mode sale report` (2 páginas).
- `test/setup.ts`, `test/setup.test.ts`: fuera el sustituto de `tiny-inflate` (`inflateInto`, `tinyInflatePath`, `tinyInflate`, el reemplazo del módulo y los imports de `node:zlib`/`Module`/`createRequire`) y su test (T10).

### `apps/web`

- `src/lib/data-source/local/sale-report-pdf.ts`: `fonts` hace `fetch` de `FONT_URLS[font.file]`, falla con `Report font <url>: <status>` si la respuesta no es `ok`, y devuelve `reportFontDataUrl(bytes)` (T11).
- `src/test/node-sale-report-pdf.ts`: `reportFontDataUrl(readFileSync(...))`, cacheado como antes (T11).
- **Nuevo** `src/lib/data-source/local/sale-report-pdf.test.ts` (T12): `serves the report fonts as sfnt data urls` y `rejects a font whose asset is not served`.
- `src/lib/data-source/local/local-sale-report.test.ts` (T3): helper `crossReport()` y test `keeps the page count of the cross-mode sale report` (2 páginas, `getDocumentProxy(...).numPages`).

### Otros

- **Nuevo** `scripts/bench/sale-report.mjs` (T1).
- `CONTRIBUTING.md`: fuera lo de descomprimir las fuentes con zlib en `test/setup.ts`; la frase del modo local sobre las fuentes ahora dice que llegan como data URLs sfnt (T15).
- `CHANGELOG.md` › `[Unreleased]` › `Changed`: el informe de venta se genera más rápido (T15).
- `specs/report-font-inflate/tasks.md`: T1–T16 marcadas. `progress/current.md`: bitácora.

`__snapshots__/cross-report.txt` no cambia.

## Mediciones (T2 antes, T14 después)

Misma máquina, una cosa detrás de otra: Node v24.19.0, Intel Core i7-14700F. «Antes» = commit `4ead97f` sin cambios en `apps/` ni `packages/` (solo con el script nuevo); «después» = árbol de trabajo de esta rama.

### API: `pnpm --filter @ikrive/api build && node scripts/bench/sale-report.mjs` (R12, R13)

```
antes:   {"firstMs":209,"medianMs":91,"runs":[106,95,94,91,91,89,88,91],"bytes":18847,"node":"v24.19.0","cpu":"Intel(R) Core(TM) i7-14700F"}
después: {"firstMs":112,"medianMs":23,"runs":[36,27,24,23,22,22,21,23],"bytes":18847,"node":"v24.19.0","cpu":"Intel(R) Core(TM) i7-14700F"}
```

| | Antes | Después | Cambio |
|---|---|---|---|
| Mediana en caliente (8 informes) | 91 ms | 23 ms | **25 %** (≤ 50 %: R13 cumple) |
| Primer informe (en frío) | 209 ms | 112 ms | 54 % |
| Bytes del PDF | 18 847 | 18 847 | igual |

### Web: `pnpm --filter @ikrive/web build` (R15)

Bytes y gzip (`gzip -9c | wc -c`) en `apps/web/dist/assets/`:

| Fichero | Antes (bytes / gzip) | Después (bytes / gzip) | Cambio |
|---|---|---|---|
| `native/sale-report-pdf-*.js` | 1 617 287 / 611 776 (`-QcIANUrC`) | 1 619 140 / 612 551 (`-YVWWfep9`) | +1 853 / +775 |
| `outfit-latin-600-normal-*.woff` | 18 412 / 18 008 | 18 412 / 18 008 | igual |
| `outfit-latin-700-normal-*.woff` | 18 344 / 17 881 | 18 344 / 17 881 | igual |
| `plus-jakarta-sans-latin-400-normal-*.woff` | 15 728 / 15 742 | 15 728 / 15 742 | igual |
| `plus-jakarta-sans-latin-600-normal-*.woff` | 16 084 / 16 082 | 16 084 / 16 082 | igual |

### Docker: `docker build -f docker/Dockerfile -t ikrive:dev . && node docker/image-size.mjs ikrive:dev` (R14)

| | Antes | Después |
|---|---|---|
| Imagen | 236,3 MB | 236,3 MB (< 250 MB) |

Además, `node docker/smoke.mjs` contra un contenedor de la imagen «después» (`docker run -d --rm -p 127.0.0.1:57443:3000 …`, parado con `docker stop <id>`): todos los checks en verde, incluido `report pdf`.

Logs (fuera del repo): `/tmp/claude-1000/s/459130790469/scratchpad/report-font-inflate-GQY2zK/` (`web-build-before.log`, `docker-before.log`, `web-build-after.log`, `docker-after.log`, `harness.log`).

## Trazabilidad

| R | Archivo › test |
|---|---|
| R1 | `packages/shared/src/sale-report-pdf/woff.test.ts` › `converts each report font to sfnt with the same tables` |
| R2 | `packages/shared/src/sale-report-pdf/woff.test.ts` › `rejects bytes that are not woff`, `rejects a table that does not inflate to its length` |
| R3 | `apps/api/test/report-fonts.test.ts` › `serves the report fonts as sfnt data urls`; `packages/shared/src/sale-report-pdf/woff.test.ts` › `encodes the sfnt as a ttf data url` |
| R4 | `apps/api/test/report-fonts.test.ts` › `reads and converts each font once`; `packages/shared/src/sale-report-pdf/render.test.ts` › `registers nothing when a source fails and tries again on the next report` |
| R5 | `apps/api/test/reports.test.ts` › `matches the cross-mode sale report` (`cross-report.txt` sin cambios) |
| R6 | `apps/api/test/reports.test.ts` › `keeps the page count of the cross-mode sale report` |
| R7 | `apps/api/test/reports.test.ts` › `embeds the brand fonts` (sin editar) |
| R8 | `apps/web/src/lib/data-source/local/sale-report-pdf.test.ts` › `serves the report fonts as sfnt data urls`, `rejects a font whose asset is not served` |
| R9 | `apps/web/src/lib/data-source/local/local-sale-report.test.ts` › `matches the cross-mode sale report` |
| R10 | `apps/web/src/lib/data-source/local/local-sale-report.test.ts` › `keeps the page count of the cross-mode sale report` |
| R11 | `apps/web/src/lib/data-source/local/local-sale-report.test.ts` › `embeds the brand fonts` (sin editar) |
| R12 | `scripts/bench/sale-report.mjs` (ejecutado; salida arriba) |
| R13 | Mediciones › API: 91 → 23 ms |
| R14 | Mediciones › Docker: 236,3 MB |
| R15 | Mediciones › Web |
| R16 | `apps/api/test/setup.ts` y `setup.test.ts` sin el sustituto; `grep tiny-inflate` solo queda en un comentario de `woff.ts` |
| R17 | `pnpm harness --full` (abajo) |

## `pnpm harness --full`

```
[OK]    128 features: 109 done, 18 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #106 report-font-inflate (in_progress)
[OK]    Rama actual: feat/report-font-inflate
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test        (shared 367, db 3, api 872, web 1023, e2e 6, mobile OK)
[OK]    Arnés en verde.
```

## Desviaciones del spec

1. **`unzlibSync` con `out` de `origLength + 1` bytes**, no `origLength` como en el fragmento del design. Con un `out` dado, fflate no amplía el buffer y descarta lo que no cabe: una tabla que descomprime a más bytes que su `origLength` saldría recortada y parecería correcta. Con un byte de margen, el resultado mide `origLength + 1` y `woffToSfnt` lanza (R2). Lo prueba `rejects a table that does not inflate to its length` con `origLength - 1` y `origLength + 1`.
2. **`registerReportFonts` guarda la promesa en curso** en vez de un flag `registered`. Cumple lo mismo que pide el design (solo marca como registrado tras registrar; si falla, el siguiente lo reintenta) y además evita registrar dos veces si dos informes empiezan a la vez, algo que con un flag tras un `await` podría pasar. Ningún task pedía test de esto; he añadido `packages/shared/src/sale-report-pdf/render.test.ts` para que el cambio tenga el suyo.
3. **T3 refactoriza el test cruzado existente**: para no duplicar ~30 líneas de siembra, la de `matches the cross-mode sale report` pasa a un helper `crossReport()` en `apps/api/test/reports.test.ts` y en `local-sale-report.test.ts`, que usan los dos tests. Las afirmaciones no cambian. Se hizo en T3, antes de tocar el código; en T10 y T13 ninguno de los dos se editó.
4. **Test extra en el modo local**: `rejects a font whose asset is not served` cubre la rama `!response.ok` que añade T11.
5. **`CONTRIBUTING.md`**: además de quitar lo de zlib en `test/setup.ts` (lo que pedía el design), he corregido la frase de «DataSource local» que decía que la API pasa rutas de disco y el modo local las `.woff` como URLs, porque ya no es así.
6. **El bench pide el informe con las opciones por defecto** (sin `hidePlate`, sin facturas), como dice el design, y también aplica `CROSS_SETTINGS` antes de crear el vehículo para que el informe salga en la configuración del escenario cruzado.
