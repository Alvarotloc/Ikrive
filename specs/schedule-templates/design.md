# Design — schedule-templates

## Idea

Una sugerencia es solo un punto de partida para crear un plan normal. La lista vive en `packages/shared`; la web añade una página para elegir y crea cada plan con `dataSource().schedules.create`, que ya existe en servidor (`apps/api/src/modules/schedules/`) y en local (`apps/web/src/lib/data-source/local/schedules.ts`).

**Sin cambios en la API, la base de datos ni `DataSource`.** El plan creado es igual que uno hecho a mano: estados, avisos, calendario, edición, export y modo local funcionan sin tocarlos.

**Tamaño:** cabe en una feature (una función, una página y un enlace). No propongo partirla.

## Tabla de sugerencias (a validar)

Los intervalos son **valores prudentes propuestos por mí**: no salen de ningún fabricante ni de una fuente consultada. Revísalos con tu criterio.

- «12 m / 15.000» = cada 12 meses o 15.000 km, lo que llegue antes. «—» = no se sugiere.
- **Combustión** = gasolina, diésel, híbrido, híbrido enchufable, GLP y GNC. **Bujías** = los mismos menos diésel.
- **Todos** incluye eléctrico y combustible «Otro». De «Otro» no se sabe si lleva motor de combustión, así que solo recibe lo que vale para cualquiera.

| Clave (`key`) | Título es / en | Categoría | Combustible | Coche y furgoneta | Moto | Camión | Otro tipo |
|---|---|---|---|---|---|---|---|
| `oil` | Aceite y filtro de aceite / Oil and oil filter | `oil_change` | Combustión | 12 m / 15.000 | 12 m / 10.000 | 12 m / 30.000 | 12 m / 10.000 |
| `air_filter` | Filtro de aire / Air filter | `filters` | Combustión | 24 m / 30.000 | 24 m / 20.000 | 24 m / 60.000 | 24 m / 20.000 |
| `cabin_filter` | Filtro del habitáculo / Cabin filter | `filters` | Todos | 12 m / 15.000 | — | 12 m / 30.000 | — |
| `fuel_filter` | Filtro de combustible / Fuel filter | `filters` | Diésel | 48 m / 60.000 | — | 24 m / 60.000 | — |
| `spark_plugs` | Bujías / Spark plugs | `other` | Bujías | 48 m / 60.000 | 24 m / 20.000 | 48 m / 60.000 | — |
| `timing_belt` | Correa de distribución / Timing belt | `other` | Combustión | 96 m / 100.000 | — | — | — |
| `coolant` | Líquido refrigerante / Coolant | `other` | Combustión | 48 m | — | 48 m | — |
| `brakes` | Revisión de frenos / Brake check | `brakes` | Todos | 12 m / 20.000 | 12 m / 10.000 | 12 m / 30.000 | 12 m / 10.000 |
| `brake_fluid` | Líquido de frenos / Brake fluid | `brakes` | Todos | 24 m | 24 m | — | — |
| `tyres` | Revisión de neumáticos / Tire check | `tires` | Todos | 12 m / 10.000 | 12 m / 10.000 | 12 m / 20.000 | 12 m / 10.000 |
| `drive_chain` | Kit de arrastre / Chain and sprockets | `other` | Todos | — | 12 m / 10.000 | — | — |
| `battery` | Revisión de la batería de 12 V / 12 V battery check | `battery` | Todos | 24 m | 24 m | 24 m | 24 m |
| `inspection` | ITV / Vehicle inspection | `inspection` | Todos | 12 m | 12 m | 12 m | 12 m |

Resultado: un coche de gasolina, híbrido, enchufable, GLP o GNC recibe 11 sugerencias; uno diésel, 11; uno eléctrico, 6 (habitáculo, frenos, líquido de frenos, neumáticos, batería e ITV).

**Millas:** km × 0,6. Da siempre valores redondos y nunca pasa del intervalo en km (0,6 < 0,6214), así que avisa un poco antes, no después:

| km | 10.000 | 15.000 | 20.000 | 30.000 | 60.000 | 100.000 |
|---|---|---|---|---|---|---|
| mi | 6.000 | 9.000 | 12.000 | 18.000 | 36.000 | 60.000 |

**Pistas** bajo tres sugerencias:

| Clave | es | en |
|---|---|---|
| `timing_belt` | Solo si tu motor lleva correa: muchos llevan cadena. | Only if your engine has a belt: many use a chain. |
| `drive_chain` | Solo si tu moto lleva cadena. El engrase es mucho más frecuente. | Only if your motorcycle has a chain. Lubrication is much more frequent. |
| `inspection` | La frecuencia depende del país, del tipo de vehículo y de su antigüedad: ajústala con tu última inspección. Si ya la tienes en Documentos, no hace falta añadirla aquí. | How often depends on the country, the vehicle type and its age: set it from your last inspection. If you already have it in Documents, there is no need to add it here. |

Fuera a propósito, por depender demasiado del modelo: caja de cambios, aire acondicionado, reglaje de válvulas, refrigerante de motos y de la batería de tracción, y sistema neumático de frenos de camiones.

## ITV

- **No depende de la antigüedad.** El vehículo solo guarda `year`, opcional, y no el país (`packages/shared/src/schemas/vehicles.ts`). No he consultado ninguna norma, así que no codifico ninguna. **Duda para ti:** ¿12 meses te vale como valor inicial? Si la tuya es menos frecuente, avisará de más, no de menos, y el intervalo se edita.
- **Exige la fecha de la última** (R21). Contar desde hoy diría «Al día» de una inspección que puede estar caducada.
- **Si el vehículo no ha pasado ninguna**, el error lleva a Documentos, que ya admite una ITV con fecha de vencimiento (`DOCUMENT_TYPES`, `inspection`).

## Última vez: por qué no basta el valor por defecto

`scheduleDefaults` usa la **compra** cuando falta la última vez. En un coche comprado hace tres años, el aceite saldría «Vencido» y generaría un aviso nada más crearlo. Por eso la web envía siempre las dos claves:

| Campo vacío | Se envía | Motivo |
|---|---|---|
| Fecha | Hoy (`todayIso()`) | El plan nace «Al día» |
| Km | La última lectura (`vehicle.odometer`), o `null` | Con `null` explícito, `scheduleDefaults` no pone los km de compra: si los pusiera, la primera lectura real podría vencerlo de golpe |

- Cada campo se rellena por separado, con el mismo texto de ayuda para ambos.
- Con km `null`, el plan cuenta solo por fecha, y por km desde que se registre un mantenimiento vinculado con km (`scheduleLastDoneUpdate`) o se edite el plan.
- Contar desde hoy **puede retrasar un aviso real** si ya tocaba. R14 lo dice en pantalla.
- Si el usuario escribe una fecha o unos km antiguos y el plan sale vencido, es correcto.
- **Umbrales** (R5): el formulario actual usa 30 días y 1.000, sea cual sea el intervalo. Con un intervalo editado a 1 mes o a 800 km, el plan nacería «Próximo». El 10 % lo evita, y se puede cambiar después editando el plan.

## packages/shared

Nuevo `src/domain/schedule-templates.ts`, exportado en `src/index.ts`; tipos de `../enums`, sin zod:

```ts
export const SCHEDULE_TEMPLATE_KEYS = ['oil', 'air_filter', /* … orden de la tabla */ 'inspection'] as const;
export type ScheduleTemplateKey = (typeof SCHEDULE_TEMPLATE_KEYS)[number];

export interface SuggestedSchedule {
  key: ScheduleTemplateKey;
  category: MaintenanceCategory;
  intervalMonths: number;
  /** In `unit`; null when it only counts by date. */
  intervalDistance: number | null;
  /** The last done date must be given: counting from today would be misleading (inspection). */
  lastDoneDateRequired: boolean;
}

export function suggestedSchedules(
  vehicle: { type: VehicleType; fuelType: FuelType }, unit: DistanceUnit,
): SuggestedSchedule[];

/** min(30, months × 3) and min(1000 km | 600 mi, floor(distance / 10)); the maximum without that interval. */
export function suggestedWarnings(
  intervals: { intervalMonths: number | null; intervalDistance: number | null }, unit: DistanceUnit,
): { warnDays: number; warnDistance: number };

/** Blank values start at today and the latest reading, never at the purchase (see `scheduleDefaults`). */
export function suggestedLastDone(
  input: { lastDoneDate?: string | undefined; lastDoneOdometer: number | null },
  odometer: number | null, today: string,
): { lastDoneDate: string; lastDoneOdometer: number | null };
```

Los datos guardan solo km. Los combustibles se clasifican con un `Record<FuelType, …>` y los tipos de vehículo con un `Record<VehicleType, …>`: un valor nuevo en los enums no compila hasta decidir qué recibe.

## Web

Rutas desde `apps/web/src/`.

| Archivo | Cambio |
|---|---|
| `routes/_app/vehicles/$vehicleId/suggested-schedules.tsx` | Nueva página. El loader **espera** a `vehicleQuery`, `schedulesQuery` y `settingsQuery` |
| `features/schedules/suggestions-form.tsx` | Lista, campos y guardado |
| `features/schedules/suggestions.ts` | Esquema, valores iniciales y cuerpo del `POST` (puro) |
| `features/schedules/form.ts` | Se extraen los campos numéricos, la fecha y la regla del intervalo de `scheduleFormSchema` para reutilizarlos; sin cambio de comportamiento |
| `features/schedules/queries.ts` | `useAddSuggestedSchedules(vehicleId)` |
| `features/schedules/schedules-section.tsx` | Enlace «Ver sugerencias» junto a «Añadir regla» |
| `routes/_app/vehicles/new.tsx` | Tras crear, navega a la página nueva en vez de a la ficha |

El loader espera a los ajustes porque `_app.tsx` solo los precarga: sin ellos, `useFormat` da km y un usuario en millas vería 15.000 en vez de 9.000.

**Recorrido.** `/vehicles/new` es el único formulario de alta: lo usan Inicio vacío (primera alta), Inicio, Vehículos y el importador CSV, con servidor y en local. Importar un zip de datos no pasa por aquí. «Ahora no» y guardar van a la ficha con `replace`, para que el botón atrás no vuelva a la lista ya usada. El aviso «Vehículo añadido» no cambia: el vehículo ya está guardado aunque se omita o se cierre la página.

**Pantalla:**

- `PageHeader` con el nombre del vehículo; después, `Warning` con el aviso del manual, visible siempre, y las ayudas de R14 y R15.
- Una tarjeta con una fila por sugerencia: casilla nativa (`accent-primary`, como `recurrence-fields.tsx`) con el título como etiqueta, el intervalo propuesto (`schedules.interval.*`), la pista y, si procede, «Ya tienes en Frenos: …».
- Al marcarla se despliegan los cuatro campos con `FormField` e `Input`, dentro de un `role="group"` con el título: las etiquetas se repiten en cada fila. Al desmarcarla se ocultan, pero conservan lo escrito.
- Móvil: campos en una columna, área táctil en toda la etiqueta y botones a lo ancho; dos columnas desde `sm`. Modo oscuro: solo tokens existentes.
- Carga y error de la página: los del router, como en la edición del vehículo. No hay estado vacío: toda combinación recibe al menos 4 sugerencias.

**Validación.** Un `z.record` por clave con una unión discriminada por `selected`: las filas sin marcar no se validan. Comprobado con el zod del repo, incluida la ruta de los errores.

**Guardado.** Un `POST /api/vehicles/:id/schedules` por plan, en serie y en el orden de la lista:

```ts
type Suggestion = { key: ScheduleTemplateKey; body: CreateMaintenanceScheduleInput };
/** Stops at the first failure; `saved` has the keys already created. Never rejects. */
mutateAsync(items: Suggestion[]): Promise<{ saved: ScheduleTemplateKey[]; failed: boolean }>;
```

Al terminar, también si falla, invalida los planes del vehículo. Si falla uno, los creados se quedan, sus filas se desmarcan y pasan a mostrar «Ya tienes…», y reintentar envía solo el resto. Si no se creó ninguno, muestra `common.error`. Mientras guarda, los botones y los campos están desactivados.

## Planes que ya existen

El aviso compara por **categoría**, no por título: no depende del idioma ni de cómo llamara el usuario a su plan. «Ya tienes en Filtros: Filtro de aire» es cierto también en la fila del habitáculo. Solo informa. Como nada viene marcado, no se duplica un plan por descuido.

## Nombres

La clave es solo de código. Al guardar, el título se escribe en el idioma del usuario, como si lo hubiera tecleado: avisos, calendario, iCal y export leen `title` tal cual, y se puede renombrar. Si cambia de idioma, los planes ya creados no se traducen.

## i18n

`schedules.templates.<key>` y `schedules.templateHints.<key>`: las tablas de arriba. En `schedules.suggestions`:

| Clave | es | en |
|---|---|---|
| `open` | Ver sugerencias | See suggestions |
| `title` | Mantenimientos sugeridos | Suggested maintenance |
| `description` | Elige los que quieras seguir. Podrás cambiarlos o añadir otros desde la ficha. | Choose the ones you want to track. You can change them or add others from the vehicle file. |
| `disclaimer` | Los intervalos son orientativos. Manda siempre el manual del fabricante. | These intervals are only a guide. The manufacturer's manual always comes first. |
| `lastDoneHelp` | Si dejas vacía la última vez, se cuenta desde hoy. Si no sabes cuándo se hizo, puede que ya toque: compruébalo. | If you leave the last time blank, it counts from today. If you don't know when it was done, it may already be due: check it. |
| `noOdometer` | Este vehículo no tiene kilometraje. Si no indicas la última vez en {{unit}}, solo se contará por fecha. | This vehicle has no mileage. Unless you enter when it was last done in {{unit}}, it only counts by date. |
| `existing` | Ya tienes en {{category}}: {{titles}} | You already have in {{category}}: {{titles}} |
| `inspectionDateRequired` | Indica la fecha de la última inspección. Si aún no ha pasado ninguna, añade su vencimiento en Documentos. | Enter the date of the last inspection. If it hasn't had one yet, add its expiry date in Documents. |
| `skip` | Ahora no | Not now |
| `submit` | Añadir seleccionados | Add selected |
| `added_one` / `added_other` | {{count}} regla añadida / {{count}} reglas añadidas | {{count}} schedule added / {{count}} schedules added |
| `partial` | Se han añadido {{saved}} de {{total}}. Vuelve a intentarlo para añadir el resto. | {{saved}} of {{total}} were added. Try again to add the rest. |

Las etiquetas de los campos son las de `schedules.fields`.

## Decisiones a validar (Gate 1)

| # | Decisión | Alternativa descartada y motivo |
|---|---|---|
| 1 | Los intervalos y sugerencias de la tabla | — |
| 2 | ITV cada 12 meses para todos y con la fecha de la última obligatoria | Calcularla con el año del vehículo: falta el país y habría que mantener normas de cada uno. Proponerla sin intervalo: más honesto, pero obliga a escribirlo siempre |
| 3 | La última vez vacía cuenta desde hoy | Desde la compra (lo que hace la API): planes vencidos de golpe en coches usados. Exigir la fecha en todos: muchos no la saben y omitirían el paso |
| 4 | Nada viene marcado | Todo marcado: un solo toque, pero crea hasta 11 planes con avisos sin revisarlos y duplica los existentes |
| 5 | Una petición por plan, con guardado parcial | Endpoint de lote en una transacción: todo o nada, pero duplica servicio, contrato y modo local para planes independientes entre sí. Con 13 como máximo y un límite general de 300 peticiones por minuto, no hace falta |
| 6 | Avisar de los planes de la misma categoría, sin bloquear | Guardar la clave de la plantilla en el plan: detecta duplicados exactos, pero pide migración y cambios en API, export e import, y no ve los hechos a mano |
| 7 | Título guardado como texto en el idioma del usuario | Guardar la clave y traducir al leer: afecta a avisos, calendario y export, y complica renombrar |
| 8 | Página propia | Diálogo sobre la ficha: 11 filas con campos caben mal en el móvil. Paso dentro del formulario de alta: no sirve desde la ficha |
| 9 | La página se abre siempre tras el alta, con «Ahora no» | Un aviso con enlace en la ficha: molesta menos, pero es fácil no verlo |
| 10 | Combustible «Otro» solo recibe lo común a todos | Tratarlo como gasolina: propondría aceite a un vehículo que quizá no lo lleva |

## Features siguientes

- **#123 `cost-forecast`**: tendrá más planes de los que partir. Ojo: un plan creado desde una sugerencia no tiene coste histórico hasta su primer mantenimiento vinculado.
- **#134 `dashboard-upcoming`**: usa `computeScheduleDue`, que no cambia.
- Ninguna necesita saber si un plan vino de una sugerencia. Si hiciera falta, la clave se puede añadir después como columna opcional.

## Riesgos

- **Falsa tranquilidad** en un coche usado con mantenimiento atrasado (decisión 3). Lo mitigan el texto de R14 y la fecha obligatoria en la ITV.
- **Respuesta perdida.** Si el servidor crea un plan pero la respuesta no llega, esa fila sigue marcada y reintentar lo duplicaría. La lista se recarga y muestra «Ya tienes…»; borrarlo es un clic.
- **Más avisos.** Cada plan añadido avisará cuando le toque.
- **Cambio de km a millas.** La app no convierte los valores guardados, tampoco los de estos planes.
- **Tests que crean vehículos por la interfaz.** `e2e/tests/vehicles.spec.ts` espera acabar en la ficha y hay que adaptarlo.
- **CPU.** Ninguna task necesita carga alta. Vitest, una ejecución a la vez con 4 workers como máximo y las suites en serie; el E2E, un solo archivo con `--workers=1`, tras un `pnpm build`.

## Fuera de alcance

- Sugerencias por marca o modelo, por país o creadas por el usuario.
- Editar en esta página el título, la categoría o los umbrales: se hace después, en la regla.
- Volver a proponer sugerencias al cambiar el tipo o el combustible del vehículo.
- Sugerencias por la API.
