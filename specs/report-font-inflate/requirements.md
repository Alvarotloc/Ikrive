# Requirements — report-font-inflate

«Fuente sfnt»: la fuente TrueType sin comprimir (cabecera `0x00010000`) que contiene las mismas tablas que su `.woff` de `@fontsource`, ya descomprimidas. «Escenario cruzado»: los datos de `packages/shared/src/sale-report-pdf/cross-scenario.ts`, que la API y el modo local ya comparan con `__snapshots__/cross-report.txt`. «Medición»: el script `scripts/bench/sale-report.mjs` (design › Medición) contra el build de producción de la API.

## Conversión

## R1
CUANDO se convierte un `.woff` de las fuentes del informe, el sistema DEBE devolver una fuente sfnt con las mismas tablas (tag, checksum y bytes descomprimidos) y la longitud `totalSfntSize` de la cabecera WOFF.

## R2
SI los bytes que se convierten no empiezan por la firma `wOFF` o una tabla no se descomprime a su `origLength` ENTONCES el sistema DEBE lanzar un error sin devolver fuente.

## API

## R3
CUANDO la API genera un informe de venta, el sistema DEBE entregar a react-pdf cada fuente de `REPORT_FONT_FILES` como fuente sfnt (data URL), no como `.woff`.

## R4
MIENTRAS el proceso de la API sigue vivo, el sistema DEBE leer y convertir cada fuente del informe una sola vez, aunque se generen varios informes.

## R5
CUANDO la API genera el informe del escenario cruzado, el sistema DEBE producir el mismo texto extraído que hoy (`cross-report.txt` sin cambios).

## R6
CUANDO la API genera el informe del escenario cruzado, el sistema DEBE producir el mismo número de páginas que antes del cambio.

## R7
CUANDO la API genera un informe de venta, el sistema DEBE incrustar los subconjuntos de Outfit y Plus Jakarta Sans (`/BaseFont /XXXXXX+Outfit-…` y `/BaseFont /XXXXXX+PlusJakartaSans-…`).

## Modo local

## R8
CUANDO el modo local genera un informe de venta, el sistema DEBE entregar a react-pdf cada fuente de `REPORT_FONT_FILES` como fuente sfnt (data URL), convertida desde el `.woff` del chunk.

## R9
CUANDO el modo local genera el informe del escenario cruzado, el sistema DEBE producir el mismo texto extraído que hoy (`cross-report.txt` sin cambios).

## R10
CUANDO el modo local genera el informe del escenario cruzado, el sistema DEBE producir el mismo número de páginas que antes del cambio.

## R11
CUANDO el modo local genera un informe de venta, el sistema DEBE incrustar los subconjuntos de Outfit y Plus Jakarta Sans.

## Medición, tamaño y tests

## R12
El script de medición DEBE medir, sobre `apps/api/dist/server.js` sin el sustituto de los tests, el tiempo de `GET /api/vehicles/:id/report.pdf` del escenario cruzado sin facturas y dar el primer informe y la mediana de los siguientes.

## R13
CUANDO se ejecuta la medición antes y después del cambio en la misma máquina, la mediana de la API después DEBE ser como mucho la mitad de la de antes.

## R14
El sistema DEBE mantener la imagen Docker por debajo de 250 MB (`node docker/image-size.mjs ikrive:dev`).

## R15
El informe de implementación DEBE dar el tamaño (bytes y gzip) del chunk `assets/native/sale-report-pdf-*.js` y de los `.woff` del build web antes y después del cambio.

## R16
El arnés de tests de la API NO DEBE sustituir `tiny-inflate`: `apps/api/test/setup.ts` pierde el sustituto y `apps/api/test/setup.test.ts` su test.

## R17
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| El informe mide el tiempo de generar un informe de venta antes y después con el código de producción (sin el sustituto de los tests), y baja al menos a la mitad en la API | R1, R2, R3, R4, R12, R13 |
| El PDF conserva el texto extraído, el número de páginas y las fuentes incrustadas, en la API y en el modo local | R5, R6, R7, R8, R9, R10, R11 |
| La imagen Docker sigue por debajo del límite de 250 MB y el informe da el cambio de tamaño de los chunks del informe en la web | R14, R15 |
| Si el sustituto de tiny-inflate de apps/api/test/setup.ts deja de hacer falta, se elimina con su test | R16 |
| pnpm harness --full pasa en verde | R17 |
