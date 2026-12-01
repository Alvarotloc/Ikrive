# Implementación #102 `tests-near-timeout` (`sdd: false`)

Solo tests, helpers, configuración de tests y dos párrafos de `CONTRIBUTING.md`. **Sin cambios en código de producción.** Sin timeouts subidos, `retry`, tests saltados o borrados, ni menos paralelismo. Las aserciones existentes se conservan; hay algunas nuevas.

## Resultado

- 10 de 10 con carga normal y 5 de 5 con 14 procesos ocupando CPU, en verde. Antes: 10 de 10 y 4 de 5.
- El test más lento pasa de 4942 a **2633 ms** (normal) y de 5218 (timeout) a **2866 ms** (con carga), con el mismo límite de 5 s.
- «saves the reminder hour»: 2577–4942 ms → **690–1269 ms**. «rate limits the report»: 1993–3790 ms → **212–565 ms**. Ambos < 1,5 s en las 10 ejecuciones (y también en las 5 con carga).
- Tests que superan 1,5 s en alguna de las 10 ejecuciones: 93 → 22. En mediana: 41 → 9.
- `pnpm harness --full`: 3 de 3 en verde.

## Método

`vitest run` de API y web a la vez (28 hilos, Node 24), con reporter JSON para la duración de cada test, en ejecuciones seguidas y sin solaparse (`flock`). La carga son 14 procesos `node -e 'for(;;);'` vivos durante todo el lote, que se matan al acabar. Script: `scratchpad/102/run.sh`. El «antes» es una copia del HEAD `3cef6e3` y el «después», el repo; mismo script para ambos. La duración es la que da Vitest: la de la función del test más sus `beforeEach`/`afterEach`.

Causas: perfil de CPU por test con `node:inspector` (dentro de la suite completa y en aislado) y marcas de tiempo por fase en `renderApp`, en «saves the reminder hour», en el de estadísticas y en `createTestApp`.

## Causas

Cada test gasta poca CPU en aislado (el de Ajustes, ~0,8 s con el perfil y los chunks, 0,2 s sin ellos), pero en la suite corren ~54 workers en 28 hilos y todo se multiplica por 6–10. Por eso lo que cuenta es la CPU propia de cada test, y sobre todo lo que paga en frío el primero de cada fichero.

| Causa | Medida | Afecta a | Arreglo |
|---|---|---|---|
| **Hoja de estilos de Sonner en jsdom.** Al importarse añade 97 reglas, casi todas de solo atributos; jsdom las comprueba contra el elemento y sus ancestros en cada `getComputedStyle` (cada `*ByRole`, cada clic) | 0,58 → 0,17 ms por llamada; ~50 % de la CPU de `local-mode` y `documents-section` | todos los tests de componentes que la cargan | `setup.ts` la quita |
| **Chunks de las rutas importados dentro del primer test** (`renderApp`, desde #94) | 0,5 s en aislado, 0,4–1,6 s en la suite; sobre todo recharts | 13 ficheros | se importan con el módulo `render-app.tsx` |
| **Primer render de la app** (V8, `Intl`, consultas por rol, CSS de jsdom) | 0,3–0,9 s en la suite | los mismos 13 | `render-app.tsx` arranca la app una vez al importarse |
| **scrypt de Better Auth** (N=16384) | ~65 de los 75 ms de CPU de preparar cada app de test | casi todos los tests de API | `test/setup.ts`: N=16 |
| **`tiny-inflate`**: fontkit descomprime la tabla de glifos entera por cada glifo, en JavaScript | 579 de ~800 ms de «rate limits the report» | todos los tests con PDF de la API | `test/setup.ts`: zlib de Node en su lugar |
| **10 PDF idénticos** en «rate limits the report» | 25 ms cada uno tras lo anterior | ese test | se genera uno y se repite |
| **1280 peticiones en serie** a ficheros, cuatro saltos al pool de hilos por petición | 1 s de 2,5 s en `stat`/`open`/`close` | «does not count or limit SPA static files…» | en paralelo por URL, las mismas 1280 |
| **Primer dibujo de los 4 gráficos** (más 300 ms del throttle de Suspense de React, que se quedan) | 1,2–1,6 s en la suite | primer test de estadísticas | `beforeAll` los dibuja una vez |

## Cambios por archivo

- `apps/web/src/test/setup.ts`: importa Sonner, quita su hoja de estilos y calienta la de jsdom. `setup.test.tsx`: test de que no queda ninguna.
- `apps/web/src/test/render-app.tsx`: chunks y un arranque de la app al importar el módulo. La espera a `onRendered` de #94 se conserva tal cual. Si el arranque deja una petición sin simular, falla con su URL.
- `apps/web/src/features/stats/vehicle-stats-section.test.tsx`: `beforeAll` con el primer dibujo. Ningún test tocado.
- `apps/api/test/setup.ts` (nuevo, en `setupFiles` de `vitest.config.ts`) y `setup.test.ts` (nuevo): el hash sigue siendo el scrypt real con los otros parámetros de Better Auth; zlib da los mismos bytes que `tiny-inflate` y es lo que recibe fontkit.
- `apps/api/test/reports.test.ts`: «rate limits the report» genera de verdad el primer PDF y repite sus bytes en las 9 peticiones siguientes. Comprueba además que se llama al generador 10 veces y que con el 429 no se llama.
- `apps/api/test/rate-limit.test.ts`: las mismas peticiones y aserciones, en paralelo por URL.
- `CONTRIBUTING.md`: `renderApp`, `setup.ts` web y `setup.ts` API.

Parte del arreglo **reduce trabajo** (Sonner, scrypt, zlib, PDF repetido) y parte **lo mueve** fuera del test (chunks, primer arranque, primer dibujo): ocurre una vez por fichero al importarlo o en `beforeAll`, y ya no cuenta para los 5 s ni en la duración medida. Es deliberado (el coste en frío no es lo que prueban los tests), pero la bajada de «saves the reminder hour» viene de las dos partes: en aislado, 213 ms (sin Sonner ni chunks) → 132 ms con el primer arranque fuera. Solo con reducción de trabajo y los chunks, en la suite quedaba entre 1,5 y 1,9 s.

## Ejecuciones

### Antes, carga normal

| # | API | Web | «saves the reminder hour» | «rate limits the report» | Test más lento | Resultado |
|---|---|---|---|---|---|---|
| 1 | 680/680 | 879/879 | 3852 | 2726 | 3852 «saves the reminder hour» | verde |
| 2 | 680/680 | 879/879 | 3339 | 3790 | 3790 «rate limits the report» | verde |
| 3 | 680/680 | 879/879 | 3924 | 2755 | 3924 «saves the reminder hour» | verde |
| 4 | 680/680 | 879/879 | 3360 | 2796 | 3360 «saves the reminder hour» | verde |
| 5 | 680/680 | 879/879 | 2577 | 3159 | 3563 «shows an error and stays on the form when the API fails» | verde |
| 6 | 680/680 | 879/879 | 3351 | 2236 | 4732 «shows a disabled account message when sign-in returns 403» | verde |
| 7 | 680/680 | 879/879 | 4942 | 1993 | 4942 «saves the reminder hour» | verde |
| 8 | 680/680 | 879/879 | 2880 | 2434 | 3628 «shows an error and stays on the form when the API fails» | verde |
| 9 | 680/680 | 879/879 | 3798 | 3227 | 4044 «shows the field error for an invalid URL» | verde |
| 10 | 680/680 | 879/879 | 3793 | 2223 | 3992 «shows an error and stays on the form when the API fails» | verde |

### Antes, 14 procesos

| # | API | Web | «saves the reminder hour» | «rate limits the report» | Test más lento | Resultado |
|---|---|---|---|---|---|---|
| 1 | 680/680 | 879/879 | 4431 | 3279 | 5052 «leaving local mode goes to welcome and keeps the data» | verde |
| 2 | 680/680 | 876/879 | 5090 | 4025 | 5218 «shows an error and stays on the form when the API fails» | **ROJA** (3 timeouts) |
| 3 | 680/680 | 879/879 | 4040 | 2947 | 4212 «the bell marks one and all as read in local mode» | verde |
| 4 | 680/680 | 879/879 | 4667 | 3445 | 4667 «saves the reminder hour» | verde |
| 5 | 680/680 | 879/879 | 3569 | 4449 | 4449 «rate limits the report» | verde |

La 2 falla en «saves the reminder hour», «shows a disabled account message…» y «shows an error and stays on the form when the API fails». Una de 5 y no 3 de 5 como en la revisión de #101; en otras dos, algún test rozó los 5 s.

### Después, carga normal (código final)

| # | API | Web | «saves the reminder hour» | «rate limits the report» | Test más lento | Resultado |
|---|---|---|---|---|---|---|
| 1 | 682/682 | 880/880 | 690 | 489 | 1855 «computes the third value from any two» | verde |
| 2 | 682/682 | 880/880 | 1269 | 257 | 2038 «hides only the add button for archived and sold vehicles» | verde |
| 3 | 682/682 | 880/880 | 922 | 502 | 2152 «hides the vin and the plate» | verde |
| 4 | 682/682 | 880/880 | 1024 | 243 | 2248 «shows the key figures in the user's units and currency» | verde |
| 5 | 682/682 | 880/880 | 903 | 430 | 2169 «creates a record, closes the dialog and shows a toast» | verde |
| 6 | 682/682 | 880/880 | 1124 | 565 | 1883 «shows the key figures in the user's units and currency» | verde |
| 7 | 682/682 | 880/880 | 793 | 286 | 2229 «does not count or limit SPA static files and client-route fa» | verde |
| 8 | 682/682 | 880/880 | 985 | 452 | 2187 «computes the third value from any two» | verde |
| 9 | 682/682 | 880/880 | 885 | 212 | 2125 «does not count or limit SPA static files and client-route fa» | verde |
| 10 | 682/682 | 880/880 | 1186 | 519 | 2633 «does not count or limit SPA static files and client-route fa» | verde |

### Después, 14 procesos (código final)

| # | API | Web | «saves the reminder hour» | «rate limits the report» | Test más lento | Resultado |
|---|---|---|---|---|---|---|
| 1 | 682/682 | 880/880 | 1420 | 340 | 2392 «refreshes the list and the status after creating, editing, r» | verde |
| 2 | 682/682 | 880/880 | 800 | 393 | 2866 «shows the key figures in the user's units and currency» | verde |
| 3 | 682/682 | 880/880 | 928 | 251 | 2084 «hides the vin and the plate» | verde |
| 4 | 682/682 | 880/880 | 688 | 398 | 1998 «refreshes the list and the status after creating, editing, r» | verde |
| 5 | 682/682 | 880/880 | 1287 | 653 | 2437 «serves the sale report as a pdf» | verde |

### Lotes anteriores, descartados porque el código cambió después

| Lote | Ejecuciones | Resultado | Test más lento | Máximo de «saves the reminder hour» |
|---|---|---|---|---|
| after1 | 10 normal | todas verdes | 3680 ms «VehicleStatsSection shows the key figures in the user's unit» | 1844 ms |
| after1 | 5 con 14 procesos | todas verdes | 4281 ms «VehicleStatsSection shows the key figures in the user's unit» | 1873 ms |
| after2 | 10 normal | todas verdes | 3850 ms «VehicleStatsSection shows the key figures in the user's unit» | 1401 ms |
| after2 | 5 con 14 procesos | todas verdes | 5024 ms «VehicleStatsSection shows the key figures in the user's unit» | 1434 ms |
| after3 | 10 normal | todas verdes | 2727 ms «rate limit does not count or limit SPA static files and clie» | 1204 ms |
| after3 | 5 con 14 procesos | todas verdes | 3087 ms «MaintenanceFormDialog creates a record, closes the dialog an» | 1576 ms |

Se repitieron por no llegar al objetivo, no por rojos: el lote 1 tenía «saves the reminder hour» en 1844 ms (> 1,5 s); en el 2, estadísticas llegó a 5024 ms con carga (pasó, pero en el límite); tras el 3 cambió la espera del `beforeAll`. Con carga, el lote 3 tuvo «saves the reminder hour» en 1576 ms: el < 1,5 s se cumple con carga normal, que es lo que pide el criterio; con carga no está garantizado.

Otras ejecuciones exploratorias (try1 a try8, 29 normales y 10 con carga, más dos iniciales del HEAD, más las marcadas): todas verdes. Rojas durante el desarrollo: una con el perfilador activado en la copia del «antes» (`rate limits the report`, 5265 ms por el sobrecoste), la primera versión de `setup.test.ts` (error mío) y una prueba descartada de `userEvent.setup({ delay: null })`.

Al final no queda ningún proceso de carga (`pgrep` vacío). `pnpm harness --full` ×3: verde (e2e 6, shared 328, db 3, api 682, web 880, y los de mobile).

## Mutaciones

Cada mutación del **código de producción** se aplica a dos copias, una con los tests de antes y otra con los de ahora, y se comparan los tests que fallan (suite completa del paquete). Número de tests que fallan:

| Mutación | Antes | Ahora |
|---|---|---|
| hour list 23 | 1 | 1 |
| hour not saved | 2 | 2 |
| no saved toast | 2 | 2 |
| admin no redirect | 1 | 1 |
| login no guard | 1 | 1 |
| photo toast | 9 | 9 |
| vehicle error toast | 2 | 2 |
| locale not applied | 2 | 2 |
| back never | 2 | 2 |
| native in web | 1 | 1 |
| server invalid | 1 | 1 |
| offline | 4 | 4 |
| reminders always | 1 | 1 |
| login error | 2 | 2 |
| no purchase figure | 1 | 1 |
| wrong figure | 1 | 1 |
| SPA: limitar `/assets` | 3 | 3 |
| report hides nothing | 2 | 2 |
| report without annexes | 9 | 9 |
| no data source guard | 9 | 9 |
| documents section | 7 | 7 |
| report limit 11 | 2 | 2 |
| report limit 9 | 2 | 2 |
| report no own limit | 2 | 2 |
| report fails | 28 | 28 |
| SPA counted | 3 | 3 |
| plain password | 0 | 1 |
| estadísticas sin gráficos | 5 | 5 |
| gráficos sin SVG | 4 | 4 |

Los **conjuntos** de tests que fallan son idénticos en todas, salvo en «plain password», que ahora detecta el test nuevo. La primera versión del `beforeAll` hacía fallar el fichero entero con «sin gráficos» (esperaba una figura); corregido y repetido.

Dos mutaciones no las detecta ningún test, ni antes ni ahora: `verify: async () => true` (cualquier contraseña vale) y limitar rutas de la SPA por `/vehicles` (parece no tener efecto: el fallback no es una ruta registrada; no lo he investigado). La primera es un hueco de cobertura anterior a esta feature.

## Tests que superan 1,5 s en alguna de las 10 ejecuciones normales

Mediana / máximo en ms, antes y después (94 tests).

| Test | Antes | Después |
|---|---|---|
| web/…/settings/settings-page.test.tsx › settings page saves the reminder hour | 3793 / 4942 | 985 / 1269 |
| web/…/auth/login-page.test.tsx › login page shows a disabled account message when sign-in returns 403 | 3279 / 4732 | 421 / 540 |
| web/…/vehicles/vehicle-save-errors.test.tsx › saving a vehicle fails shows an error and stays on the form when the API fails | 3563 / 4275 | 477 / 587 |
| api/test/rate-limit.test.ts › rate limit does not count or limit SPA static files and client-route fallback | 2461 / 4168 | 2031 / 2633 |
| web/…/mobile/local-mode.test.tsx › local mode leaving local mode goes to welcome and keeps the data | 3214 / 4147 | 554 / 902 |
| web/…/mobile/server-screen.test.tsx › server screen shows the field error for an invalid URL | 3490 / 4044 | 664 / 814 |
| web/…/mobile/camera-restore-handler.test.tsx › CameraRestoreHandler restores a vehicle photo on the edit page after the app was killed | 3052 / 3832 | 455 / 832 |
| api/test/reports.test.ts › sale report rate limits the report | 2755 / 3790 | 452 / 565 |
| web/…/documents/documents-section.test.tsx › DocumentsSection refreshes the list and the status after creating, editing, renewing and deleting | 2877 / 3505 | 1524 / 1821 |
| web/…/stats/vehicle-stats-section.test.tsx › VehicleStatsSection shows the key figures in the user's units and currency | 3149 / 3468 | 1763 / 2248 |
| web/…/fuel/fuel-log-form.test.tsx › FuelLogFormDialog computes the third value from any two | 2519 / 3416 | 1750 / 2187 |
| web/…/mobile/welcome.test.tsx › welcome screen native app without a server: redirects every route to the welcome screen without calling the API | 2607 / 3304 | 407 / 626 |
| web/…/schedules/schedule-form.test.tsx › ScheduleFormDialog creates a schedule, closes the dialog and shows a toast | 2196 / 3263 | 1579 / 1925 |
| web/…/maintenance/maintenance-form.test.tsx › MaintenanceFormDialog creates a record, closes the dialog and shows a toast | 2537 / 3222 | 1746 / 2169 |
| web/…/documents/document-form.test.tsx › DocumentFormDialog shows field errors without calling the API | 1995 / 3105 | 1345 / 1679 |
| api/test/reports.test.ts › sale report hides the vin and the plate | 2028 / 2977 | 1425 / 2152 |
| web/…/mobile/local-mode.test.tsx › local mode the bell marks one and all as read in local mode | 2283 / 2910 | 1053 / 1180 |
| web/…/reports/sale-report-dialog.test.tsx › SaleReportDialog opens an accessible dialog with the report options | 1861 / 2861 | 1210 / 1589 |
| api/test/reports.test.ts › sale report serves the sale report as a pdf | 1931 / 2833 | 1186 / 1609 |
| api/test/report-shares.test.ts › public sale report applies the stored options | 1880 / 2583 | 1188 / 1564 |
| web/…/reports/report-shares-section.test.tsx › ReportSharesSection creating a link creates a link with the checked options and lets the user copy it | 2052 / 2531 | 1118 / 1479 |
| web/…/documents/documents-section.test.tsx › DocumentsSection hides only the add button for archived and sold vehicles | 2204 / 2512 | 1749 / 2038 |
| api/test/admin-users.test.ts › GET /api/admin/users lists users with status and vehicle count | 1688 / 2423 | 686 / 1111 |
| web/…/maintenance/maintenance-timeline.test.tsx › MaintenanceSection falls back to all when the filtered category loses its last record | 1706 / 2405 | 1255 / 1574 |
| web/…/documents/documents-section.test.tsx › DocumentsSection deletes a document and warns about its files only after confirming | 1794 / 2397 | 888 / 1154 |
| web/…/documents/renew-form.test.tsx › RenewDocumentDialog rejects a blank, equal or earlier date without calling the API | 1713 / 2365 | 1473 / 1824 |
| web/…/reports/sale-report-dialog.test.tsx › SaleReportDialog warns that free text is not redacted | 1520 / 2293 | 959 / 1197 |
| api/test/report-shares.test.ts › report shares revocation and authorization hides other users' vehicles | 1719 / 2272 | 1205 / 1409 |
| web/…/notification-channels/channels-section.test.tsx › NotificationChannelsSection adds a channel and shows it in the list | 1756 / 2266 | 1621 / 1871 |
| api/test/csv-import.test.ts › csv import rejects a CSV over the size limit before parsing | 1621 / 2203 | 1182 / 1879 |
| web/…/expenses/expenses-section.test.tsx › ExpensesSection falls back to all when the filtered category loses its last expense | 1517 / 2177 | 1113 / 1388 |
| web/…/maintenance/maintenance-attachments.test.tsx › MaintenanceAttachmentsDialog lists images with their thumbnail and PDFs with an icon, all linking to the original | 1442 / 2153 | 959 / 1275 |
| web/…/reports/report-shares-section.test.tsx › ReportSharesSection creating a link offers a 30-day link by default with 7 and 90 days | 1413 / 2133 | 1077 / 1255 |
| web/…/schedules/schedules-section.test.tsx › SchedulesSection shows the add button only for active vehicles | 1459 / 2111 | 1199 / 1253 |
| web/…/expenses/expenses-section.test.tsx › ExpensesSection shows the add button only for active vehicles | 1628 / 2091 | 1321 / 1456 |
| web/…/notification-channels/channels-section.test.tsx › NotificationChannelsSection deletes a channel after confirming | 1614 / 2079 | 1036 / 1086 |
| api/test/reports.test.ts › sale report renders the report contents | 1441 / 2061 | 976 / 1245 |
| api/test/data-import.test.ts › data import POST /api/me/import imports an export | 1738 / 2057 | 1152 / 1597 |
| api/test/mobile-auth.test.ts › CORS adds CORS headers to responses and errors for an allowed origin | 958 / 2053 | 248 / 303 |
| web/…/stats/vehicle-stats-section.test.tsx › VehicleStatsSection shows the consumption of an electric vehicle in kWh | 1186 / 2036 | 1002 / 1605 |
| web/…/csv-import/csv-import-wizard.test.tsx › CsvImportWizard input lets the user pick a vehicle and a CSV file | 1370 / 2027 | 794 / 953 |
| web/…/maintenance/maintenance-timeline.test.tsx › MaintenanceSection deletes a record only after confirming | 1401 / 2020 | 830 / 963 |
| api/test/oidc-flow.test.ts › login without the provider does not change login without OIDC | 1443 / 2013 | 683 / 1293 |
| web/…/reports/sale-report-dialog.test.tsx › SaleReportDialog starts unchecked every time it opens | 1282 / 1975 | 948 / 1178 |
| web/…/schedules/schedules-section.test.tsx › SchedulesSection reloads the list after creating a schedule | 1698 / 1963 | 948 / 1351 |
| web/…/notifications/local-reminders-refresh.test.tsx › LocalRemindersRefresh server mode and web never listen for resume | 1585 / 1935 | 297 / 462 |
| web/…/fuel/fuel-logs-section.test.tsx › FuelLogsSection deletes a log only after confirming | 1675 / 1923 | 922 / 1082 |
| web/…/navigation/app-navigation.test.tsx › AppNavigation keeps focus inside the menu while open | 1612 / 1905 | 1460 / 1966 |
| web/…/documents/document-form.test.tsx › DocumentFormDialog shows the generic error and uploads nothing when saving fails | 1424 / 1858 | 812 / 889 |
| web/…/documents/document-attachments.test.tsx › DocumentAttachmentsDialog deletes a file only after confirming and refreshes the list | 1452 / 1847 | 828 / 1332 |
| web/…/reports/report-shares-section.test.tsx › ReportSharesSection revoking a link revokes an active link after confirming | 1308 / 1839 | 593 / 688 |
| api/test/mobile-auth.test.ts › files with a bearer token answers 404 to another user's token | 1281 / 1805 | 348 / 381 |
| api/test/attachments.test.ts › maintenance attachments uploads several invoices to a maintenance record | 1184 / 1798 | 862 / 1093 |
| web/…/mobile/server-screen.test.tsx › server screen warns that an http server is not encrypted without blocking the connection | 1414 / 1778 | 890 / 988 |
| api/test/notification-channels-dispatch.test.ts › sending notifications through channels sends new notifications through the owner's enabled channels | 1501 / 1759 | 810 / 1077 |
| web/…/vehicles/vehicle-save-errors.test.tsx › saving a vehicle fails shows an error and stays on the form when the phone database fails | 1277 / 1751 | 532 / 702 |
| web/…/maintenance/maintenance-timeline.test.tsx › MaintenanceSection shows the add button only for active vehicles | 1617 / 1737 | 1058 / 1183 |
| api/test/reports.test.ts › sale report invoices does not change the report without includeInvoices | 1479 / 1725 | 899 / 1318 |
| web/…/stats/vehicle-stats-section.test.tsx › VehicleStatsSection renders the four charts when there is data | 1332 / 1708 | 817 / 1038 |
| web/…/admin-users/users-page.test.tsx › AdminUsersPage lists the users with role, status, sign-up date and vehicles | 1010 / 1704 | 721 / 1173 |
| web/…/schedules/schedules-section.test.tsx › SchedulesSection deletes a schedule only after confirming | 1382 / 1697 | 813 / 930 |
| api/test/mobile-auth.test.ts › disabled accounts rejects the tokens of a disabled account | 931 / 1694 | 141 / 284 |
| web/…/fuel/fuel-logs-section.test.tsx › FuelLogsSection shows the add button only for active vehicles | 1509 / 1669 | 1265 / 1378 |
| web/…/documents/documents-section.test.tsx › DocumentsSection lists the documents in the order received | 1146 / 1656 | 733 / 1235 |
| web/…/reports/sale-report-dialog.test.tsx › SaleReportDialog requests the report with the checked options and downloads it with the API file name | 1343 / 1651 | 597 / 772 |
| web/…/notification-channels/channel-form.test.tsx › ChannelFormDialog creates a gotify channel | 1284 / 1645 | 763 / 878 |
| api/test/reports.test.ts › sale report invoices appends invoices in table order | 1153 / 1640 | 1150 / 1409 |
| web/…/mobile/camera-restore-handler.test.tsx › CameraRestoreHandler restores an invoice draft into the create form without saving it | 1239 / 1623 | 797 / 854 |
| api/test/rate-limit.test.ts › rate limit answers 429 past the maximum whatever the spelling | 773 / 1613 | 1168 / 1701 |
| web/…/schedules/schedules-section.test.tsx › SchedulesSection lists the schedules ordered by due status and date | 1111 / 1611 | 930 / 1078 |
| web/…/mobile/local-mode.test.tsx › local mode shows the bell with the local reminders on start | 1109 / 1610 | 445 / 688 |
| api/test/odometer-nudge.test.ts › runOdometerNudge weekday and time zone uses the user's time zone for the weekday | 1039 / 1602 | 262 / 319 |
| api/test/auth.test.ts › auth makes the first user admin and later users regular users | 938 / 1601 | 453 / 669 |
| web/…/fuel/fuel-log-form.test.tsx › FuelLogFormDialog opens with today, full tank and the last odometer proposed | 978 / 1600 | 744 / 966 |
| api/test/data-import.test.ts › data import validation rejects a request without a zip | 921 / 1598 | 486 / 944 |
| api/test/admin-users.test.ts › POST /api/admin/users/:id/disable and /enable disables a user and closes their sessions | 875 / 1594 | 182 / 308 |
| web/…/settings/use-user-locale.test.tsx › user locale shows the authenticated app in the locale saved in the settings | 1416 / 1577 | 186 / 276 |
| api/test/reminders.test.ts › runReminders reminder hour only evaluates owners whose local hour reached their reminder hour | 1086 / 1576 | 185 / 265 |
| web/…/documents/document-attachments.test.tsx › DocumentAttachmentsDialog cache keys invalidates only the files of its document after deleting | 1040 / 1571 | 691 / 805 |
| api/test/reports.test.ts › sale report uses the owner's settings | 1107 / 1564 | 691 / 1350 |
| web/…/documents/renew-form.test.tsx › RenewDocumentDialog disables save and ignores closing while uploading | 1234 / 1564 | 613 / 733 |
| api/test/mobile-auth.test.ts › bearer sessions returns a session token on sign-up and sign-in | 1278 / 1557 | 667 / 812 |
| web/…/expenses/expenses-section.test.tsx › ExpensesSection deletes an expense only after confirming | 1291 / 1552 | 783 / 949 |
| api/test/documents.test.ts › vehicle documents creates, lists, reads, updates and deletes a document | 1230 / 1545 | 722 / 1225 |
| web/…/schedules/schedule-form.test.tsx › ScheduleFormDialog shows field errors without calling the API | 1058 / 1542 | 792 / 933 |
| api/test/stats.test.ts › vehicle stats returns the stats of a vehicle with data | 1222 / 1539 | 841 / 1276 |
| web/…/expenses/expense-form.test.tsx › ExpenseFormDialog shows field errors without calling the API when the form is invalid | 1238 / 1534 | 1754 / 1936 |
| web/…/fuel/fuel-log-form.test.tsx › FuelLogFormDialog keeps a value the user types over the computed one | 987 / 1528 | 568 / 800 |
| api/test/report-shares.test.ts › public sale report serves the report without a session | 1279 / 1526 | 837 / 1042 |
| web/…/documents/document-form.test.tsx › DocumentFormDialog creates a document without expiry date | 993 / 1520 | 728 / 978 |
| web/…/documents/document-form.test.tsx › DocumentFormDialog opens with insurance, 30 days and empty fields | 1106 / 1512 | 900 / 1201 |
| web/…/documents/document-form.test.tsx › DocumentFormDialog files when creating adds a camera photo as a pending file | 739 / 1508 | 390 / 614 |
| api/test/fuel-logs.test.ts › fuel logs creates, lists, reads, updates and deletes fuel logs | 1399 / 1507 | 852 / 1362 |
| web/…/expenses/expense-form.test.tsx › ExpenseFormDialog creates an expense, closes the dialog and shows a toast | 980 / 1373 | 1139 / 1590 |

## Criterios

| Acceptance | Estado |
|---|---|
| Medición, causas y lista > 1,5 s | secciones «Causas» y última tabla |
| Los dos tests nombrados conservan lo que comprueban y < 1,5 s | 1269 y 565 ms de máximo; mutaciones |
| Arreglo en el helper común | `setup.ts` (web y API), `render-app.tsx` |
| 10 ejecuciones normales y 5 con carga | 15 de 15 en verde |
| `pnpm harness --full` | 3 de 3 |

## No comprobado y avisos

- No se ha ejecutado en la CI (menos núcleos y otra CPU). Las cifras son de este equipo.
- Quedan 22 tests por encima de 1,5 s alguna vez (máximo 2633 ms): son formularios y secciones que pagan el frío de su fichero o teclean mucho. El criterio solo exige listarlos.
- **Sonner:** sin su CSS, un test no detectaría que un toast no se puede pulsar por `pointer-events` o no se ve por `opacity`. Ningún test actual lo comprueba.
- **Producción (no tocado):** `fontkit` + WOFF descomprime la tabla de glifos por cada glifo; afecta igual al servidor real y supone unos dos tercios del tiempo de generar un informe. Usar TTF o cachearla lo aceleraría. Candidata a feature.
- **Cobertura:** la API no tiene un test que falle si se acepta cualquier contraseña.
- `data-dir.test.ts` (proceso hijo con timeout propio de 30 s) no es de los lentos hoy y no se ha tocado.
- El reemplazo de `tiny-inflate` depende de cómo Node enlaza CommonJS desde ESM; `setup.test.ts` falla si deja de funcionar.
