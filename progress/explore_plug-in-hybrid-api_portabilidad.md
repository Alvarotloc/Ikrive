# Exploración para #127 `plug-in-hybrid-api`: portabilidad, CSV y contrato público

Solo he leído código; no he ejecutado tests. Llamo «campo nuevo» al que distinga combustible de carga.

## Lo más importante
- **Zip antiguo:** ya hay patrón. `formatVersion` sigue en 1 y el campo nuevo va con `.default(...)` **después** de `.required()`.
- **Riesgo de pérdida silenciosa:** si la columna tiene default en la BD, el import del zip puede olvidarla sin error de TypeScript (ver 1).
- **Contradicción con lo actual:** hoy un repostaje eléctrico de Drivvo de un solo combustible entra en un PHEV **como litres, sin aviso**.
- **Ninguna validación cruza** `vehicle.fuelType` con el repostaje: ni en el zip, ni en la API, ni en local, ni al cambiar el tipo del vehículo.

## 1. Export/import en zip

**Formato**
- `DATA_EXPORT_FORMAT_VERSION = 1` (`packages/shared/src/schemas/data-export.ts:21`). El import exige exactamente esa versión antes de validar el esquema (`apps/api/src/modules/data-import/service.ts:82-89`).
- Los esquemas son `z.object` normales: **descartan claves desconocidas**, no las rechazan. Un servidor anterior importaría un zip nuevo sin el campo y las cargas pasarían a ser litros sin avisar. Los specs de #87 y #89 lo tratan como downgrade no soportado (`specs/vehicle-expenses-api/design.md:170`, `specs/vehicle-documents-api/design.md:176`). `specs/recurring-expenses-api/design.md:158` dice que fallaría «por la validación estricta»; el esquema actual no hace eso.
- `fuelLogExportSchema = fuelLogFieldsSchema.required().extend({...})` (`data-export.ts:70-76`). Si el campo se añade solo a `fuelLogFieldsSchema`, `.required()` lo hace obligatorio y pierde el default (comentario en `data-export.ts:79`), así que **los zips antiguos fallarían**. Hay que redefinirlo en el `.extend`.

**Precedentes** (todos con `formatVersion` 1)

| Feature | Cómo se hizo |
|---|---|
| Gastos, documentos | `z.array(...).default([])` en el vehículo (`data-export.ts:119,121`) |
| Gastos recurrentes | campos con `.nullable().default(null)` tras `.required()` (`data-export.ts:83-92`). Es el caso más parecido |

Subir a la versión 2 se descartó por escrito (`specs/vehicle-expenses-api/design.md:153`). El default no altera la deduplicación: la huella se calcula sobre los bytes de `data.json`.

**Validaciones cruzadas**
- `checkIntegrity` (`data-export.ts:171-251`) cubre ids únicos, referencias dentro del vehículo, lecturas enlazadas una sola vez y rutas. En `fuelLogs` (235-239) solo mira id y lectura; el sitio natural para la regla nueva es ese, donde `vehicle` está a mano.
- `checkSettings` exige la misma moneda, distancia y volumen, o responde 409 (`data-import/service.ts:57,352-361`).
- El export no se valida a propósito: nunca falla (`packages/shared/src/domain/data-export-builder.ts:279-280`). Una regla estricta en el import puede crear **zips que Ikrive exporta y luego rechaza**.

**Dónde tocar**
- Builder común de servidor y local: `data-export-builder.ts:239-251`, campo a campo. `z.infer` obliga a incluirlo.
- Import: `data-import/service.ts:228-243`, también campo a campo. `ImportPlan.fuelLogs` es `$inferInsert` (`data-import/repository.ts:31`), donde una columna con default es opcional: **olvidarla compila y guarda el default**. Hace falta un test de ida y vuelta con una carga.
- El export local lee todas las columnas (`apps/web/src/lib/data-source/local/data-export.ts:85-91`), sin cambios.
- **En local no hay import de zip:** responde 501 (`local-data-source.test.ts:1071`, `local/index.ts:56`). «El DataSource local lo soporta» equivale a exportar.
- Migración: la última es `0018_recurring_expenses`. Local usa los mismos SQL (`local/migrations.ts:13-34`).

## 2. Import CSV

Parsers en `packages/shared/src/csv-import/`: Fuelio, Drivvo, LubeLogger y genérico con mapeo.

| Formato | Unidad de cantidad | ¿Distingue electricidad? |
|---|---|---|
| Fuelio | `null` (`fuelio.ts:134-138`) | No. `TankNumber` y `FuelType` existen en la cabecera (fixture: `1` y `110`), pero **no se leen** (`fuelio.ts:38-57`). No hay documentado qué código es eléctrico |
| Drivvo | `null` (`drivvo.ts:130-133`) | En parte, por nombre: `/electr\|eletr\|kwh/` (`drivvo.ts:71`) |
| LubeLogger | `liters`/`litres` → `l`, `gallons` → `gal`, resto `null` (`lubelogger.ts:29,128-132`) | No |
| Genérico | `null` | No hay columna para ello (`generic.ts:36-41`) |

**Drivvo** (hasta 3 combustibles por fila, `drivvo.ts:80-121`)
- Electricidad con otro combustible: error `mixed_fuel_units` en la fila (85-87). En un PHEV es justo el caso legítimo.
- Varios de la misma clase: se suman en un repostaje con el aviso `merged_fuels`.
- **Un solo combustible: se ignora el nombre** (88-98). Una carga eléctrica acaba en la unidad del vehículo, sea cual sea.
- Partir una fila en dos repostajes parece viable: `normalize` puede emitir varios drafts y cada uno crea su lectura. Compartirían `sourceRow`, que es lo que usa el informe de errores.

**Unidades**
- `target.quantity` es **una sola unidad por fichero** (`types.ts:42`), y si difiere se rechaza el fichero entero con `unit_mismatch` (`parse.ts:85-87,178-181`). No se convierte nada.
- Se calcula con `fuelQuantityUnit` en tres sitios: `apps/api/src/modules/csv-import/service.ts:55`, `local/csv-import.ts:90` y `csv-import-wizard.tsx:83`. También en `csv-import.perf.ts:89`.
- `sourceUnits: { quantity: 'kwh' }` ya es válido en la petición (`schemas/csv-import.ts:50-56`), pero un PHEV lo rechaza hoy, porque su destino es volumen. El asistente web no envía `sourceUnits` (`wizard.ts:47-64`).

**Duplicados**
- Clave: `fuel|fecha|km|cantidad(3)|total(2)` (`keys.ts:18-21`). Se compara con las filas guardadas y con las del fichero (`apply.ts:50-60,117-127`).
- No se persiste, se recalcula, así que se puede cambiar sin migrar. Efecto secundario: si incluye el campo nuevo, una carga importada antes como combustible **se duplicaría** al reimportar el CSV ya clasificada.
- Si se incluye, hay que ampliar el `Pick` de `apply.ts:26`; los `as CreateFuelLog` (54) ocultarían un olvido.

**Aplicación**
- Servidor (`csv-import/repository.ts:24-28`) y local (`local/csv-import.ts:55-57`) hacen `...row.data`: el campo pasa solo si está en `createFuelLogSchema`, que valida cada fila (`parse.ts:53-57`).
- Los lotes locales se ajustan solos al número de columnas (`local/csv-import.ts:31`).
- El parser no conoce `fuelType`, solo `target`: no puede saber si el vehículo es PHEV.

## 3. Contrato público

- OpenAPI se genera de los esquemas zod de las rutas (`apps/api/src/lib/openapi.ts:70-101`), así que el campo saldrá solo. La regla que depende del vehículo no cabe en el esquema: habrá que describirla.
- Rutas en `apps/api/src/modules/fuel-logs/routes.ts`: GET lista y detalle, POST, PATCH, DELETE. Usan `app.authenticate`, que acepta sesión y token `ikv_` (`plugins/auth.ts:86-99`). Un token también exporta e importa.
- `docs/api.md` no documenta repostajes; sus ejemplos son del odómetro.

**Clientes que pueden omitir el campo**
1. Scripts con token.
2. APK antigua contra un servidor nuevo: soportado, `docs/mobile.md:16` pide actualizar antes el servidor. No he encontrado negociación de versión.
3. La web, hasta que llegue #128.
4. SPA en caché (PWA).

- **Al revés:** `createFuelLogSchema` y `updateFuelLogSchema` descartan claves desconocidas. Un cliente nuevo contra un servidor antiguo recibe 201 y la carga queda como combustible.
- **PATCH:** `updateFuelLogSchema` redefine los campos con default para que un PATCH parcial no los reinicie (`schemas/fuel-logs.ts:63-66`). El campo nuevo necesita lo mismo, o editar desde un cliente antiguo convertiría una carga en combustible.
- **Lectura:** un cliente antiguo mostrará los kWh de una carga como litros. Solo se corrige actualizándolo.
- La regla debe ir en `fuel-logs/service.ts:72-88` y `local/fuel-logs.ts:76-131`. Hoy `requireVehicle` del servidor (30-32) no devuelve el vehículo.
- `updateVehicleSchema` permite cambiar `fuelType` (`schemas/vehicles.ts:32-39`) y no se comprueban los repostajes existentes.

## 4. Tests y fixtures

| Área | Ficheros y puntos útiles |
|---|---|
| Esquema del zip | `packages/shared/src/schemas/data-export.test.ts`: v1 sin recurrencia (248), límites (380, 442), y 616 **prohíbe `.max(` y `.length(`** en `data-export.ts` |
| Builder | `packages/shared/src/domain/data-export-builder.test.ts` (189, 240) |
| Import API | `apps/api/test/data-import.test.ts`: zip v1 sin campos (1031, **plantilla directa**), ida y vuelta (1230, 1362), zip de cliente (1552, 1583) |
| Export | `apps/api/test/data-export.test.ts:195`; `local-export.test.ts:107` |
| Parsers CSV | `drivvo.test.ts`: 120 (fusión) y **258 (`mixed_fuel_units`)**; `fuelio`, `lubelogger`, `generic`, `keys`, `apply`, `parse` |
| CSV aplicado | `apps/api/test/csv-import.test.ts` (507, unidades); `local-csv-import.test.ts` (387, snapshot `__snapshots__/csv-import-equivalence.json`, que puede cambiar) |
| Uniones CSV | `schemas/csv-import.test.ts:27`: esquema y tipos del parser deben coincidir |
| Repostajes | `schemas/fuel-logs.test.ts:42`; `apps/api/test/fuel-logs.test.ts`; `local-data-source.test.ts` |
| Unidad | `domain/fuel.test.ts:4-11`: fija que `plugin_hybrid` da `l`/`gal` |
| OpenAPI | `apps/api/test/openapi.test.ts`: no comprueba el cuerpo de repostajes |

Fixtures en `csv-import/fixtures/`: ninguno tiene electricidad. No he encontrado tests de import CSV en un vehículo eléctrico ni PHEV; las búsquedas de `plugin_hybrid` en tests solo dan `fuel.test.ts`.

## Casos dudosos para el spec

1. **Campo ausente al crear:** en un PHEV, ¿combustible por defecto (compatible con los clientes de arriba) o 400?
2. **Vehículos que no son PHEV:** ¿qué se guarda y devuelve? Con default `fuel`, un eléctrico quedaría como `fuel` aunque su unidad sea kWh. Alternativas: `null`, o derivarlo del vehículo. También condiciona el default de la migración y del zip antiguo.
3. **Valor incompatible** (carga en gasolina, combustible en eléctrico): ¿400 o se ignora? ¿Y un valor redundante pero correcto?
4. **Cambiar `fuelType` de un PHEV con cargas:** ¿bloquear, permitir y conservar, o reclasificar? ¿Y pasar de eléctrico a PHEV, cuyos registros antiguos están en kWh?
5. **Zip incoherente:** ¿rechazar con 400 o aceptar? Depende del punto 4: si el cambio de tipo se permite, rechazar rompería la ida y vuelta.
6. **PATCH que cambia la clase:** ¿se permite sin enviar cantidad? Los litros pasarían a kWh con el mismo número.
7. **Drivvo mixto en PHEV:** ¿dos repostajes o mantener `mixed_fuel_units`? Si son dos, ¿qué pasa con `sourceRow` y los contadores?
8. **Drivvo con solo electricidad en PHEV:** ¿clasificar por nombre? ¿Y en un vehículo de gasolina, donde hoy entra como litros?
9. **Fuelio:** ¿interpretar `FuelType`/`TankNumber` sin documentación, o todo como combustible con aviso?
10. **LubeLogger y genérico:** ¿todo como combustible, `sourceUnits: kwh` para el fichero entero, o columna nueva en el mapeo? Lo último cambia la interfaz, que quizá toque a #128.
11. **`target` del parser:** ¿cómo expresa que un PHEV admite dos unidades? Afecta a `unit_mismatch` y a su mensaje.
12. **Clave de duplicados:** ¿incluir la clase? Evita confundir combustible y carga idénticos, a cambio del efecto de reimportación descrito.
13. **Zip nuevo en servidor antiguo:** ¿basta avisar en el CHANGELOG, como en #87 y #89?

