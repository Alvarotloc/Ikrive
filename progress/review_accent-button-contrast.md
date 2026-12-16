# Review — #130 accent-button-contrast (`sdd: false`)

**Veredicto:** APPROVED

Criterios: los `acceptance` de `feature_list.json` y la decisión del humano (opción 1: borde sutil en la variante `accent` del botón, sin cambiar los colores del tema).

## Trazabilidad acceptance ↔ tests
- A1 (texto ≥ 4.5:1 en claro y oscuro, también en hover): [x] `apps/web/src/theme-contrast.test.ts` › `light|dark: accent-foreground on accent` y `… on accent-strong` (hover). Lee los colores reales de `index.css` (`@theme` → `:root` / `.dark` sobre `:root`) y afirma `toBeGreaterThanOrEqual(4.5)`. Medidos: 9.00 / 7.58 en claro y 8.43 / 6.60 en oscuro. También cubre `success`/`accent` y `foreground`/`accent`.
- A2 (un test calcula el contraste a partir de los colores del tema): [x] mismo fichero. No copia colores a mano, falla si un token no es `#rrggbb` opaco y comprueba la fórmula con un caso de control (21:1 y 4.48:1).
- A3 (capturas de Ajustes en claro, oscuro y móvil): [x] `/tmp/claude-1000/s/523705794220/scratchpad/accent-button-ring-Rig0Df/shots/` (claro, oscuro, móvil claro y oscuro, y hover). He abierto las de móvil claro y escritorio oscuro: «Crear token» se lee bien y se ve el contorno.
- A4 (harness en verde): [x] ver Checkpoints C6.
- Decisión del humano (borde sutil, sin cambiar colores): [x] `apps/web/src/components/ui/button.tsx:13` usa `inset-ring inset-ring-accent-strong`. Lo cubren `apps/web/src/components/ui/button.test.tsx` › `outlines the accent variant…` (clases presentes y sin `border`) y `keeps the other variants without the ring`. `theme-contrast.test.ts` añade que el borde destaca más que el relleno sobre `card` y `background`, en claro y oscuro. `index.css` no cambia.

## Tasks
- No aplica (`sdd: false`, sin `tasks.md`). Se han cumplido el plan de `progress/current.md` y las dos vueltas del informe.

## Checkpoints
- C1: [x] `pnpm harness` OK. Solo #130 está `in_progress` y la rama es `feat/accent-button-contrast`.
- C2: [x] No aplica (sin spec). En su lugar, los acceptance están trazados arriba.
- C3: [x] El diff solo toca `button.tsx` (una variante) y los dos tests nuevos, además de `feature_list.json` (estado) y `progress/`. No hay refactors ni cambios de otras features.
- C4: [x] Solo web. Reutiliza el componente `Button` de marca y no añade textos de i18n.
- C5: [x] Sin `any` ni `@ts-ignore`, sin código comentado ni `console.log`. El comentario de `button.tsx` explica el porqué.
- C6: [x] Por la restricción de CPU no he lanzado `pnpm harness --full`. He ejecutado sus pasos de uno en uno: `pnpm lint` (732 ficheros, sin errores), `pnpm typecheck` (db, api y web `Done`) y `vitest run --maxWorkers=4` en `apps/web` (141 ficheros, 1155 tests en verde). Los tests afirman valores concretos. Las capturas están referenciadas en el informe.
- C7: [x] `progress/impl_accent-button-contrast.md` recoge ficheros, trazabilidad y verificación de las dos vueltas. `progress/current.md` está al día. `docs/PLAN.md` no cambia porque la feature no cierra fase ni cambia decisiones.

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- No se han cambiado colores. El texto ya cumplía AA. El problema era el relleno menta frente a la tarjeta blanca (1.31:1), y el borde lo sube a 1.56:1 en claro. Es sutil, como se pidió, y no llega al 3:1 de WCAG 1.4.11, que aquí no es obligatorio porque el texto identifica el botón.
- En hover, el relleno pasa a `accent-strong` y el borde se funde con él. Es aceptable porque en hover el relleno ya destaca más.
- El cambio afecta a todos los botones `accent` (11 usos: secciones de vehículo, Ajustes, inicio, `app-login`), no solo a Ajustes. Es lo esperado con la opción 1. Solo hay capturas de Ajustes.
- Biome ignora `components/ui`, así que el lint no revisa `button.tsx` ni `button.test.tsx`. Ya pasaba antes con los demás ficheros de esa carpeta.
- De los tests, solo he vuelto a ejecutar los de `apps/web`, el único paquete que toca el diff. Los demás (shared, db, api, e2e unit, mobile) los ejecutó en verde el implementer, también de uno en uno.
- `docs/screenshots/` (README) no se ha regenerado. Es opcional y depende de si el humano quiere reflejar el contorno.

## Cambios requeridos
Ninguno.
