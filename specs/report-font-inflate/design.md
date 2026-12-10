# Design — report-font-inflate

## Causa (comprobada en el código)

`fontkit@2.0.4` › `WOFFFont._getTableStream(tag)` descomprime la tabla entera con `tiny-inflate` en **cada** llamada, y `TTFGlyph._decode`/`_getCBox` y el subsetting la llaman por glifo con `'glyf'`. Con una fuente sfnt, `_getTableStream` devuelve el stream del fichero sin descomprimir nada. `@react-pdf/font` carga la fuente una vez por proceso (`FontSource.loadResultPromise`) desde una ruta (`fontkit.open`, solo Node), una URL (`fetch`) o un data URL base64 (`fontkit.create`); el build de navegador no admite rutas.

`@fontsource/*` solo publica `.woff` y `.woff2` (react-pdf no lee woff2). Ninguna fuente TTF está disponible sin generarla.

## Solución

Convertir cada `.woff` a sfnt **una vez**, en memoria, con `fflate` (ya dependencia de `packages/shared`, síncrono y en JS, así que funciona igual en Node y en el WebView), y dar a react-pdf un data URL `data:font/ttf;base64,…`. Mismo código en la API y en el modo local; los ficheros que se empaquetan (`dist/fonts/*.woff`, assets `?url` de la web) no cambian.

Prototipo en el scratchpad (render de `renderSaleReportPdf`, mediana de 7 renders en caliente tras uno en frío, esta máquina):

| Informe | WOFF hoy | Sustituto zlib de los tests | sfnt |
|---|---|---|---|
| Escenario cruzado (3 mantenimientos) | 87 ms (frío 219) | — | 21 ms (frío 111) |
| 40 mantenimientos | 145 ms | 96 ms | 81 ms |
| 200 mantenimientos | 566 ms | — | 505 ms |

El PDF resultante tiene los mismos bytes de longitud (25 014) con WOFF y con sfnt. Lo que queda en informes largos es maquetación de react-pdf, fuera de esta feature. Tamaños sfnt: 33 376, 33 228, 29 700 y 29 696 bytes (frente a 18 412, 18 344, 15 728 y 16 084 en WOFF); viven solo en memoria.

## Decisiones a validar en Gate 1

1. **Conversión en tiempo de ejecución con `fflate`**, no fuentes TTF en el build ni `DecompressionStream` (ver alternativas). Ni la imagen ni los assets de fuentes cambian de tamaño; el chunk `sale-report-pdf` crece lo que ocupe `woff.ts` y el `unzlibSync` de fflate si Rolldown no lo comparte ya con el chunk del export (R15 lo mide).
2. **El criterio «a la mitad» (R13) se mide con el escenario cruzado sin facturas** (`includeInvoices: false`): es el informe de referencia de los tests y el que aísla el coste de las fuentes. Se compara la **mediana en caliente**; el primer informe tras arrancar también se da, sin umbral. En historiales de cientos de mantenimientos la mejora es menor (≈10 % con 200), porque domina la maquetación: se documenta, no se persigue aquí.
3. **`ReportFontSource` pasa a `(font) => string | Promise<string>`**: el modo local tiene que leer el `.woff` del asset con `fetch` antes de convertirlo. `renderSaleReportPdf` resuelve las cuatro fuentes antes de `Font.register`; si una falla, no registra nada y el siguiente informe lo vuelve a intentar (hoy, una fuente que falla en react-pdf deja el `FontSource` rechazado para siempre).
4. **La medición no es una prueba pesada**: un proceso del servidor y 9 peticiones secuenciales (1 en frío + 8; el límite de la ruta es 10 por minuto), unos segundos de un núcleo, más un `pnpm build` y un `docker build` normales. No hace falta avisar antes; si el leader lo prefiere, se avisa igualmente.
5. **El sustituto de `tiny-inflate` se elimina** (R16): con sfnt fontkit ya no llama a `tiny-inflate`, así que los tests de la API pasan por el código de producción. El sustituto de scrypt se queda.

## Archivos por capa

### `packages/shared`

- **Nuevo** `src/sale-report-pdf/woff.ts`:
  ```ts
  /** sfnt (TrueType) with the tables of `woff`, inflated. Throws if `woff` is not WOFF or a table does not inflate to its `origLength`. */
  export function woffToSfnt(woff: Uint8Array): Uint8Array;
  /** `data:font/ttf;base64,…` of `woffToSfnt(woff)`: what react-pdf loads in Node and in the browser. */
  export function reportFontDataUrl(woff: Uint8Array): string;
  ```
  Cabecera sfnt con `flavor`, `numTables`, `searchRange`/`entrySelector`/`rangeShift`; directorio en el orden del WOFF (ya ordenado por tag); cada tabla con `unzlibSync(data, { out: new Uint8Array(origLength) })` si `compLength < origLength`, copiada tal cual si no, alineada a 4 bytes; checksums copiados del WOFF. Base64 con `btoa` por trozos (global en Node y navegador). Sin `Buffer` ni `node:*`.
- `src/sale-report-pdf/render.tsx`: `ReportFontSource` → `(font: ReportFontFile) => string | Promise<string>`; `registerReportFonts` pasa a `async` y espera todas las fuentes antes de `Font.register` (el flag `registered` se pone solo tras registrar). JSDoc actualizado.
- `src/sale-report-pdf/index.ts`: exporta `woffToSfnt` y `reportFontDataUrl`.
- `src/domain/sale-report-fonts.ts`: solo el JSDoc (las `.woff` son el origen; react-pdf recibe sfnt).

### `apps/api`

- `src/modules/reports/pdf/fonts.ts`: se queda `resolveReportFont`; **nuevo**
  ```ts
  /** Report fonts as sfnt data URLs, read and converted once per font (`resolveReportFont`). */
  export function createReportFontSource(read: (path: string) => Uint8Array = readFileSync): ReportFontSource;
  ```
  con un `Map<file, string>` interno.
- `src/modules/reports/service.ts`: una sola instancia de `createReportFontSource()` en `createReportsService` (caché por proceso), en lugar de `(font) => resolveReportFont(...)`.
- `test/setup.ts`: fuera `inflateInto`, `tinyInflatePath`, `tinyInflate` y el reemplazo del módulo (y los imports de `node:module`/`node:zlib` que solo usaba eso). `test/setup.test.ts`: fuera `inflates the report fonts to the same bytes as tiny-inflate`.
- `tsup.config.ts` y `test/build.test.ts`: sin cambios (siguen copiando los `.woff`).

### `apps/web`

- `src/lib/data-source/local/sale-report-pdf.ts`: `fonts` lee `FONT_URLS[font.file]` con `fetch`, y devuelve `reportFontDataUrl(bytes)`.
- `src/test/node-sale-report-pdf.ts`: `fonts` devuelve `reportFontDataUrl(readFileSync(...))` cacheado, igual que el chunk, en vez del data URL del `.woff`.
- `native-only.test.ts`, `pwa/config.ts`: sin cambios.

### Otros

- **Nuevo** `scripts/bench/sale-report.mjs` (ver Medición).
- `CONTRIBUTING.md` › Tests: quitar «y descomprime las fuentes del informe con zlib en vez de con `tiny-inflate`».
- `CHANGELOG.md` › `[Unreleased]` › `Changed`: el informe de venta se genera más rápido, en el servidor y en el teléfono.

Sin cambios de BD, de contrato HTTP ni de UI.

## Medición (R12, R13)

`scripts/bench/sale-report.mjs`, en Node sin dependencias, siguiendo `e2e/server.mjs` y `docker/smoke.mjs`:

1. Falla si no existe `apps/api/dist/server.js`.
2. `DATA_DIR` con `mkdtemp`, puerto libre (`listen(0)`), arranca el servidor con `NODE_ENV=production`, `REMINDERS_ENABLED=false`, `LOG_LEVEL=warn`, sin `WEB_DIST_DIR`; guarda el PID del hijo y solo para ese proceso.
3. Espera `/api/health`, registra un usuario (`origin` = base URL, como el smoke), crea el vehículo, las lecturas y los mantenimientos del escenario cruzado (copiados en el script: es `.mjs` y no importa TypeScript).
4. 9 peticiones secuenciales a `report.pdf` (opciones por defecto, sin facturas); comprueba 200 y `%PDF-`; imprime una línea JSON `{ firstMs, medianMs, runs, bytes, node, cpu }`.
5. Para el servidor y borra el `DATA_DIR` también si falla.

Reproducible: el «antes» se obtiene ejecutando el script sobre el commit padre del merge (`git worktree add <scratchpad>/before <commit>`, copiando el script, `pnpm install --offline`, `pnpm --filter @ikrive/api build`). Para esta feature, el implementer lo ejecuta antes de tocar `apps/` y `packages/` (T1).

## Tests

- `packages/shared/src/sale-report-pdf/woff.test.ts`: cada fuente de `REPORT_FONT_FILES` comparada con `node:zlib` tabla a tabla y con la suma de comprobación sfnt de cada tabla. `@fontsource/outfit` y `@fontsource/plus-jakarta-sans` (`^5.3.0`, como la API y la web) pasan a `devDependencies` de `packages/shared`: hoy no se resuelven desde el paquete.
- API y local: los tests existentes `embeds the brand fonts` y `matches the cross-mode sale report`, más uno nuevo de número de páginas y otro de que la fuente entregada es sfnt.

## Alternativas descartadas

- **Generar `.ttf` en el build** (`tsup` `onSuccess` y un plugin de Vite): dos caminos (dev/tests seguirían leyendo `.woff`), +57 KB en la imagen y en `assets/` de la web, y un plugin de Vite propio para un `?url` distinto.
- **Versionar los `.ttf` en el repo**: se desincronizan de la versión de `@fontsource/*` y añaden binarios.
- **`DecompressionStream('deflate')`**: asíncrono también en la API y depende de la versión del WebView (minSdk 24); `fflate` ya está en el paquete y es síncrono.
- **Llevar el sustituto zlib a producción o parchear fontkit (`pnpm patch`) para cachear la tabla**: el sustituto toca la caché de `require` de un paquete que tsup empaqueta y no sirve en el WebView; el parche hay que rehacerlo en cada versión de fontkit. Además el sustituto seguía por debajo de sfnt (96 frente a 81 ms en el prototipo).

## Riesgos

- **Fuente mal convertida**: el PDF saldría con glifos rotos sin fallar. Lo cubren el test tabla a tabla (R1), el snapshot de texto cruzado (R5, R9) y las fuentes incrustadas (R7, R11).
- **Memoria**: ~170 KB de data URLs por proceso en la API y en el WebView, solo después del primer informe.
- **`fetch` del asset falla en el teléfono**: el informe falla como hoy si react-pdf no puede cargar la fuente, pero ya no queda roto para los siguientes (decisión 3).
- **Medición ruidosa**: misma máquina, mismo Node y sin otras cargas; se dan las dos medianas y la CPU.

## Fuera de alcance

- Acelerar la maquetación de react-pdf en informes largos.
- Medir en un teléfono real (la conversión es la misma función; el modo local se comprueba en Node con el kit de tests).
- Cambiar las fuentes o sus pesos, o usar woff2.
