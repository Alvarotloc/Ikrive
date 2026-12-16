# Implementación: #130 `accent-button-contrast` (`sdd: false`)

**Estado: done, con una observación para el humano.** El texto del botón accent **ya cumplía** WCAG AA (≥ 4.5:1) en claro y en oscuro, también en hover, con los colores de `main`. No he cambiado colores: no hay un fallo de AA que corregir, y elegir otros colores sería una decisión de diseño sin un criterio que la guíe. Ahora un test comprueba el contraste. Lo que se ve flojo en móvil y en claro es probablemente el **botón contra la tarjeta blanca** (1.31:1), no el texto (detalle y opciones abajo).

## Medición (colores reales de `apps/web/src/index.css`)

| Par (texto / fondo) | Uso | Claro | Oscuro |
|---|---|---|---|
| `accent-foreground` / `accent` | botón accent, elemento activo del menú, `CheckItem`, hueco de foto del expediente | #2d3a3a / #c5e8e0 → **9.00** | #c5e8e0 / #24413c → **8.43** |
| `accent-foreground` / `accent-strong` | botón accent en hover | #2d3a3a / #a8d9cd → **7.58** | #c5e8e0 / #2e524b → **6.60** |
| `success` / `accent` | `Badge` variante `status` | #355647 / #c5e8e0 → **6.21** | #a8d9cd / #24413c → **7.10** |
| `foreground` / `accent` | icono de `welcome.tsx` | #2d3a3a / #c5e8e0 → **9.00** | #e7efed / #24413c → **9.47** |
| `accent` / `card` (no es texto) | borde visual del botón sobre la tarjeta | #c5e8e0 / #ffffff → **1.31** | — |

Comprobado en el navegador (`getComputedStyle` del botón «Crear token» en `/settings`): reposo claro `rgb(45,58,58)` sobre `rgb(197,232,224)`, hover claro sobre `rgb(168,217,205)`; oscuro `rgb(197,232,224)` sobre `rgb(36,65,60)` y, en hover, sobre `rgb(46,82,75)`. En el viewport táctil (390×844, `isMobile`, `hasTouch`) el hover no se aplica: Tailwind v4 lo limita a `@media (hover: hover)`.

Otros usos de los tokens revisados (`grep accent apps/web/src`): `bg-accent` con `text-accent-foreground`, `text-success` o `text-foreground` son las filas de la tabla. `stats-charts.tsx` usa `accent-strong` como color de serie y `accent` como cursor del tooltip (opacidad 0.4), sin texto encima. `accent-primary` es `accent-color` de los checkbox (otro token). Como no cambia ningún color, no se rompe ningún contraste.

## Observación para el leader y el humano

El aviso decía «poco contraste en modo claro, visto en móvil». Medido, el texto se lee bien (9:1). Lo que tiene poco contraste es el **relleno menta del botón contra la tarjeta blanca o el fondo #f9fafb (1.31:1 / 1.26:1)**: el botón apenas se distingue de la superficie, sobre todo en una pantalla de móvil con mucho brillo. WCAG no lo exige para un botón que se identifica por su texto (1.4.11 pide 3:1 en límites de componentes, pero no si el texto basta para identificarlo). Aun así, es la explicación más probable de lo que se vio.

Si el humano quiere corregirlo, las opciones son decisiones de diseño (no las he aplicado):
1. Un borde sutil en la variante accent, p. ej. `border border-accent-strong` o un `ring` con `--accent-dark` oscurecido. Mantiene el menta de la marca.
2. Oscurecer `--accent` en claro manteniendo el tono (p. ej. hacia #a8d9cd). Cambia la identidad visual: también cambiaría el menú activo, los badges y el hueco del expediente.
3. Dejarlo como está.

El test nuevo protege cualquiera de las tres: si un cambio baja el texto de 4.5:1, falla.

## Cambios por archivo

- `apps/web/src/theme-contrast.test.ts` (nuevo, proyecto `unit`):
  - Lee `index.css` con `readFileSync`, igual que `features/pwa/config.test.ts`. Sin colores copiados a mano.
  - Resuelve cada token de Tailwind con `@theme` (`--color-accent-foreground` → `var(--accent-ink)`) y luego con `:root` (claro) o con `.dark` sobre `:root` (oscuro).
  - Exige colores `#rrggbb` opacos, y si no lo son falla con un mensaje claro.
  - Calcula la luminancia relativa y el contraste de WCAG 2.x. Un caso de control comprueba la fórmula: negro/blanco = 21 y #777/blanco ≈ 4.48.
  - Afirma ≥ 4.5 para los cuatro pares de la tabla en claro y en oscuro (9 tests).
- `progress/current.md`: bitácora.
- No ha cambiado ningún color (`index.css`, `button.tsx` sin tocar).

## Trazabilidad

| Acceptance | Evidencia |
|---|---|
| Texto del botón accent ≥ 4.5:1 en claro y oscuro, también en hover | `apps/web/src/theme-contrast.test.ts` › `light: accent-foreground on accent …`, `light: accent-foreground on accent-strong …`, `dark: accent-foreground on accent …`, `dark: accent-foreground on accent-strong …` (+ medición en el navegador, arriba) |
| Un test comprueba ese contraste a partir de los colores del tema | `apps/web/src/theme-contrast.test.ts` (lee `index.css`; `computes the WCAG ratio` valida la fórmula) |
| Capturas en claro, oscuro y móvil de Ajustes | rutas abajo |
| `pnpm harness --full` en verde | sección siguiente |

## Capturas (fuera del repo)

Build de `apps/web` con `vite build --outDir` en el scratchpad. API desde el código (`tsx src/server.ts`) en `127.0.0.1:3117`, con un `DATA_DIR` temporal y `WEB_DIST_DIR` apuntando a ese build. Los puertos 3117 y 5173 estaban libres; usé el build porque coincide con lo que se despliega. Capturas con playwright-core contra `/usr/bin/google-chrome`, en `es-ES`. El servidor lo paré por su PID (380591) después de comprobar su línea de órdenes y su directorio.

- Claro (1280×900): `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-light.png` y hover: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-light-button-hover.png`
- Oscuro (1280×900): `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-dark.png` y hover: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-dark-button-hover.png`
- Móvil claro (390×844 @2x): `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-mobile.png`
- Móvil oscuro (390×844 @2x): `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots/settings-mobile-dark.png`
- Script: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-contrast-3bozIg/shots.mjs`

En las cuatro capturas, «Crear token» y «Activar feed» se leen bien. En claro, el relleno menta destaca poco sobre la tarjeta blanca (ver la observación).

## Verificación

Por la restricción de CPU no lancé `pnpm harness --full` tal cual: su `pnpm -r test` arranca a la vez las suites de varios paquetes, sin límite de workers. Ejecuté sus mismos pasos **de uno en uno**, con `--maxWorkers=4` y con `pgrep -af vitest` vacío antes de empezar:

- `pnpm harness`: `[OK] Arnés en verde.` (rama `feat/accent-button-contrast`)
- `pnpm lint` (`biome check .`): 732 archivos, sin errores. La primera pasada falló por el formato del test nuevo, corregido.
- `pnpm typecheck`: api y web `Done`. La primera pasada falló por dos tipos opcionales del `matchAll` en el test nuevo, corregidos con valores por defecto, sin `any` ni `@ts-ignore`.
- Tests (vitest, de uno en uno, `--maxWorkers=4`):
  - `packages/shared`: 47 archivos, 387 tests ✓
  - `packages/db`: 1 archivo, 3 tests ✓
  - `apps/api`: 62 archivos, 955 tests ✓
  - `apps/web`: 140 archivos, 1149 tests ✓ (incluye los 9 nuevos)
  - `e2e` (unitarios): 2 archivos, 6 tests ✓
  - `apps/mobile` (`node --test`): 45 tests ✓

Si el leader quiere la ejecución literal de `pnpm harness --full`, conviene limitarla, p. ej. con `pnpm -r --workspace-concurrency=1` o con un `maxWorkers` en la configuración. Queda fuera del alcance de esta feature.

## Desviaciones

- **No he ajustado `accent`/`accent-foreground`/`accent-strong`**, aunque la tarea lo pedía. La premisa (texto por debajo de AA) no se cumple con los valores actuales. Cualquier cambio de color sería una decisión de diseño que no me corresponde. Queda planteada arriba para el humano.
- `pnpm harness --full` lo ejecuté por pasos y de uno en uno, por la restricción de CPU.

---

## Segunda vuelta: borde sutil en la variante accent (opción 1 del humano)

**Estado: done.** El humano eligió la opción 1. La variante `accent` del botón lleva ahora un borde de 1 px en `accent-strong`. No cambia ningún color del tema ni ningún otro uso de `accent`.

### Enfoque: `inset-ring` en vez de `border`

`border` añade 2 px de alto y de ancho. Medido en `/settings`, la variante `outline`, que sí tiene `border`, mide 48.5 px de alto y la `default` 46.5 px. Para que el botón accent no se desplace, uso `inset-ring inset-ring-accent-strong` (Tailwind v4): es un `box-shadow` interior de 1 px, que no ocupa espacio en el layout. La transición del botón ya incluía `box-shadow`, y el foco usa `outline`, así que no chocan.

Medido en el navegador (build servido por la API):
- Altura: «Guardar» (default) 46.5 px, «Crear token» y «Activar feed» (accent) 46.5 px, «Añadir canal» (accent, `sm`) 36 px, igual que los demás `sm`. No cambia el tamaño.
- `box-shadow` calculado: claro `rgb(168, 217, 205) 0 0 0 1px inset`, oscuro `rgb(46, 82, 75) 0 0 0 1px inset`.
- Hover: el relleno pasa a `accent-strong` y se funde con el borde, que es del mismo color. No pasa nada, porque en hover el relleno ya destaca más sobre la tarjeta (1.56:1 en claro). En oscuro, el hover se ve bien (captura).

### Contraste del borde (no es texto)

| Par | Claro | Oscuro |
|---|---|---|
| borde `accent-strong` / `card` | #a8d9cd / #ffffff → **1.56** | #2e524b / #1a2424 → **1.83** |
| borde `accent-strong` / `background` | #a8d9cd / #f9fafb → **1.49** | #2e524b / #121a1a → **2.04** |
| (antes) relleno `accent` / `card` | 1.31 | 1.43 |
| (antes) relleno `accent` / `background` | 1.26 | 1.60 |
| borde / relleno | 1.19 | 1.28 |

Es un borde **sutil**, como se pidió: no llega a 3:1 (WCAG 1.4.11, que aquí no es obligatorio porque el texto identifica el botón). Llegar a 3:1 contra el blanco exigiría un tono bastante más oscuro, p. ej. de la familia de `success`. Eso sería otro token y otra decisión de diseño.

### Cambios por archivo (esta vuelta)

- `apps/web/src/components/ui/button.tsx`: variante `accent` con `inset-ring inset-ring-accent-strong` y un comentario que explica por qué no es `border`.
- `apps/web/src/components/ui/button.test.tsx` (nuevo, proyecto `component`): el botón accent tiene `inset-ring` + `inset-ring-accent-strong` y no tiene la clase `border`. La variante por defecto no tiene el ring.
- `apps/web/src/theme-contrast.test.ts`: 4 tests nuevos (claro/oscuro × `card`/`background`). El borde `accent-strong` destaca sobre la superficie más que el relleno `accent`. Así no se fija un umbral arbitrario, pero falla si un cambio de paleta deja el borde menos visible que el relleno.
- Nota: Biome ignora `**/components/ui` (`biome.json`), así que el lint no revisa `button.tsx` ni su test, igual que pasa con `dialog.test.tsx`.

### Trazabilidad (esta vuelta)

| Requisito | Evidencia |
|---|---|
| Borde sutil en la variante accent | `apps/web/src/components/ui/button.test.tsx` › `outlines the accent variant with an inset ring that takes no layout space` |
| No cambia el tamaño respecto a las demás variantes | mismo test (sin `border`) + medición de 46.5 px en el navegador |
| No cambia otros usos de `accent` ni los colores del tema | `button.test.tsx` › `keeps the other variants without the ring`; `index.css` sin tocar |
| El borde se distingue de `card`/`background` (medido) | `apps/web/src/theme-contrast.test.ts` › `light/dark: the accent button ring stands out from card/background more than its fill` |
| El texto sigue en AA | los 8 tests de contraste de la primera vuelta, sin cambios |

### Capturas (fuera del repo, directorio nuevo)

Mismo método: `vite build --outDir` en el scratchpad y API con `tsx src/server.ts` en `127.0.0.1:3117` (puerto libre), con `DATA_DIR` y `WEB_DIST_DIR` temporales. Capturas con playwright-core y `/usr/bin/google-chrome` en `es-ES`. Paré el servidor por PID (node 397789, y después el `pnpm exec` 397725) tras comprobar su línea de órdenes y su cwd (`apps/api`).

- Claro: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-light.png`, hover: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-light-button-hover.png`
- Oscuro: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-dark.png`, hover: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-dark-button-hover.png`
- Móvil claro: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-mobile.png`
- Móvil oscuro: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/settings-mobile-dark.png`
- Scripts: `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots.mjs` y `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/measure.mjs` (alturas por variante)

En móvil claro, «Crear token» se ve ahora con un contorno menta más oscuro sobre la tarjeta blanca. En oscuro, el borde es un filo algo más claro que el relleno y no desentona. En móvil (táctil) el hover no se aplica, igual que antes.

### Verificación (esta vuelta)

Igual que en la primera vuelta: los pasos de `pnpm harness --full` de uno en uno, con `--maxWorkers=4` y sin otro vitest en marcha (`pgrep -af vitest` vacío).

- `pnpm harness`: `[OK] Arnés en verde.`
- `pnpm lint`: 732 archivos, sin errores.
- `pnpm typecheck`: api y web `Done`.
- Tests: `apps/web` 141 archivos / 1155 tests ✓ (+1 archivo, +6 tests). `packages/shared` 387 ✓, `packages/db` 3 ✓, `apps/api` 955 ✓, `e2e` 6 ✓, `apps/mobile` 45 ✓.

### Desviaciones

- Usé `inset-ring` en lugar del `border border-accent-strong` del ejemplo, para no cambiar el tamaño del botón (lo permitía la indicación del leader). El color es el mismo.
- `pnpm harness --full` lo ejecuté por pasos y de uno en uno, por la restricción de CPU.
