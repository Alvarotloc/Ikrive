# Implementación: #105 `web-tests-order-independent`

Feature `"sdd": false`: sin spec; guía = `acceptance` de `feature_list.json` y el plan de `progress/current.md`.

Restricción de CPU respetada: todas las pasadas de la suite de web con `--maxWorkers=14`, de una en una (nunca en paralelo ni en background). `pnpm harness --full` con `VITEST_MAX_WORKERS=14`. Pasadas: 22 de la suite completa de web (1 de diagnóstico, 1 de comprobación, 10 semillas que destaparon un tercer fallo y 10 semillas finales) más 5 pasadas cortas filtradas a pocos ficheros.

## Tests que fallaban en orden aleatorio

Diagnóstico con `vitest run --sequence.shuffle --sequence.seed=<n>` en `apps/web`. Tres causas distintas:

### 1. Flag `loaded` de los módulos nativos (caché de módulos del runner)

Cada fichero mockea un `lib/native-*` con una factory de `vi.mock` que pone `loaded = true`. El runner guarda el módulo mockeado en caché todo el fichero: la factory corre una sola vez, así que tras el primer test que lo importa `loaded` sigue en `true`, y los tests «la web nunca lo carga» solo pasaban si iban primero (los ficheros lo decían en comentarios: «web tests go first»). Con la semilla 1 fallaron 4; los demás caen según la semilla:

- `src/components/camera-capture-button.test.tsx` › web: opens the camera without saving anything nor loading native code
- `src/features/mobile/back-button-handler.test.tsx` › web: never loads the native back button module
- `src/features/notifications/local-reminders-refresh.test.tsx` › server mode and web never listen for resume
- `src/features/settings/settings-page.test.tsx` › web: hides the phone notifications card and never loads the native module
- `src/features/schedules/add-to-calendar.test.tsx` › web: offers Google, Outlook and .ics without loading the native calendar (mismo patrón)
- `src/lib/download.test.ts` › los 3 tests `web: …` (mismo patrón, con `./native-files` y `./native-export`)

### 2. Toasts de Sonner (store a nivel de módulo)

Sonner guarda los toasts en un store de módulo y repite los activos a cada `Toaster` nuevo. 28 ficheros ya hacían `toast.dismiss()` en su `afterEach`, pero `settings-page.test.tsx` no: con la semilla 7 (filtrado a los ficheros afectados) falló

- `src/features/settings/settings-page.test.tsx` › saves the reminder hour — «Found multiple elements with the text: Ajustes guardados» (el toast de otro test que guardó antes). Los otros dos tests de guardado ya lo esquivaban («Earlier tests' toasts may still be on screen»).

### 3. Idioma de i18n (singleton)

`use-user-locale.test.tsx` volvía a `es` en su `afterEach` de `describe`, que Vitest ejecuta **antes** del `afterEach` de `setup.ts` (y de su `cleanup()`): la app seguía montada y `useUserLocale` podía volver a poner `en` (settings con `locale: 'en'`). Con la semilla 31337 falló

- `src/features/settings/use-user-locale.test.tsx` › shows the authenticated app in the locale saved in the settings — `expected 'en' to be 'es'`.

## Arreglo

Las tres causas son comunes; el arreglo va en el helper y el setup comunes:

| Archivo | Cambio |
| --- | --- |
| `apps/web/src/test/module-imports.ts` (nuevo) | `trackImports(path, factory)`: antes de cada test pone `loaded = false` y vuelve a registrar el mock con `vi.doMock`. Vitest invalida el módulo en caché cada vez que se registra un mock (`mockPath` → `invalidateModuleById`), así que el siguiente `import()` vuelve a ejecutar la factory. Devuelve `{ loaded }` por test. El `vi.mock` hoisted se mantiene en cada fichero. |
| `apps/web/src/test/module-imports.test.ts` (nuevo) | Dos tests que importan `@/lib/native-calendar` y afirman `loaded` false → true: el que corra segundo prueba el reinicio. |
| `apps/web/src/test/setup.ts` | `afterEach` (ahora `async`): `toast.dismiss()` tras `cleanup()`; y `i18n.changeLanguage('es')` si el idioma cambió, tras `cleanup()` (nada montado puede volver a cambiarlo) y antes de `localStorage.clear()` (`languageChanged` guarda el idioma). |
| `apps/web/src/test/setup.test.tsx` | Dos parejas de tests (toasts e idioma): el que corra segundo prueba el reinicio. Comprobado que la de toasts falla sin `toast.dismiss()` en el setup. |
| `camera-capture-button.test.tsx`, `back-button-handler.test.tsx`, `local-reminders-refresh.test.tsx`, `settings-page.test.tsx`, `add-to-calendar.test.tsx`, `lib/download.test.ts` | La factory se extrae a `module()` dentro del `vi.hoisted`; `vi.mock(path, () => x.module())` + `trackImports('@/lib/…', x.module)`. Las aserciones `loaded` se mantienen todas (false en web, true en nativo); solo cambia el objeto que las lleva. Fuera los comentarios «va primero». |
| `use-user-locale.test.tsx`, `odometer-form.test.tsx` | Fuera su `afterEach` que volvía a `es` (y el `localStorage.clear()` duplicado): ahora lo hace el setup, en el momento correcto. |

No se ha saltado ningún test ni quitado ninguna aserción (la suite de web pasa de 1014 a 1020 tests: los 6 nuevos del helper y del setup). Los `toast.dismiss()` que ya tenían 28 ficheros se dejan: son redundantes pero inocuos.

## Verificación: 10 semillas

`pnpm exec vitest run --maxWorkers=14 --sequence.shuffle --sequence.seed=<n>` en `apps/web`, de una en una, con el código final:

| Semilla | Resultado |
| --- | --- |
| 1 | 1020 passed (1020) |
| 2 | 1020 passed (1020) |
| 3 | 1020 passed (1020) |
| 42 | 1020 passed (1020) |
| 123 | 1020 passed (1020) |
| 777 | 1020 passed (1020) |
| 2026 | 1020 passed (1020) |
| 9999 | 1020 passed (1020) |
| 31337 | 1020 passed (1020) |
| 65535 | 1020 passed (1020) |

(Antes de arreglar el idioma, la misma tanda dio 9/10: la 31337 falló en `use-user-locale`. La semilla 1 sin ningún arreglo: 4 failed | 1010 passed.)

## `pnpm harness --full`

`VITEST_MAX_WORKERS=14 pnpm harness --full` → `[OK] Arnés en verde.`

- lint: `Checked 684 files … No fixes applied.`
- typecheck: OK
- test: e2e 6/6, packages/shared 362/362, packages/db 3/3, apps/api 870/870, apps/web 1020/1020 (130 ficheros), apps/mobile OK.

## Desviaciones

Ninguna respecto a los `acceptance`. Sugerencia (no aplicada, fuera de alcance): mencionar `trackImports` en `CONTRIBUTING.md` › Tests para los futuros tests de «la web no carga el módulo nativo».
