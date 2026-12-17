# Review — #135 account-password-change

**Veredicto:** APPROVED (segunda revisión)

No he encontrado ningún fallo en el código de producción. La primera revisión pidió un test para la parte «cargando» de R13; ya está y detecta la regresión.

## Trazabilidad requirements ↔ tests

**API** = `apps/api/test/change-password.test.ts`; **UI** = `apps/web/src/features/account/change-password-section.test.tsx`; **form** = `apps/web/src/features/account/form.test.ts`.

- R1: [x] API:75, :106 y :124 (la nueva entra, la anterior da 401)
- R2: [x] `apps/api/test/wrong-password.test.ts:101` (400 `INVALID_PASSWORD`, filas de usuarios, cuentas y sesiones idénticas)
- R3, R4: [x] API:75 (7 y 129 → 400 con su código y filas idénticas; 8 y 128 → 200)
- R5: [x] API:106 y :124 (cookie y token anteriores → 401, queda 1 sesión; la de Bob sigue en :106)
- R6: [x] API:106 (la cookie de la respuesta → 200 en `/api/me`)
- R7: [x] API:124 (token nuevo → 200, distinto del anterior, expuesto por CORS)
- R8: [x] API:183 (3 × 400, la cuarta 429, otra IP 400). No cubre la duración de la ventana: ver Avisos
- R9: [x] `apps/api/test/api-tokens.test.ts:378` (403 y la contraseña original sigue entrando)
- R10: [x] API:145 (400 con su código, filas idénticas, sesión viva)
- R11: [x] API:163 (el token responde 200 después del cambio)
- R12: [x] UI:85 (web y app con servidor); `features/account/queries.test.tsx:10`
- R13: [x] UI:112 (cargando: no está con la consulta pendiente y aparece al responder); UI:103 (solo OIDC y error); `features/account/queries.test.tsx:10`
- R14: [x] `features/mobile/local-mode.test.tsx:367` y su `afterEach`, que exige 0 llamadas a `fetch`
- R15, R16: [x] UI:131 (cuerpo exacto, toast, tres campos vacíos)
- R17: [x] UI:159 (token guardado y enviado en el `PATCH` siguiente)
- R18, R19: [x] UI:197 (error en su campo, 0 peticiones); form:26 y :38
- R20: [x] UI:208 (`aria-invalid` y descripción del campo)
- R21, R22: [x] UI:238 (429, 500 y red); form:55
- R23: [x] `features/auth/register-page.test.tsx:10`, form:26, API:75. Por búsqueda, los límites solo están definidos en `packages/shared/src/schemas/auth.ts`
- R24: [x] `apps/web/src/i18n/locales.test.ts:165` (textos exactos en ambos idiomas)

## Tasks

- T1..T17: [x]. En `tasks.md` solo cambian las casillas.

## Checkpoints

- C1: [x]
- C2: [x]
- C3: [x]
- C4: [x]
- C5: [x]
- C6: [x] con el registro del arnés del leader; no lo he repetido
- C7: [x]

## Hallazgos

1. **Resuelto.** R13 nombra «cargando o error» y ningún test cubría «cargando»: pintar la tarjeta durante la carga (`change-password-section.tsx:21`) dejaba los tests en verde. Con el test nuevo (UI:112), esa misma mutación falla, y solo en él.

No queda ninguno abierto.

## Puntos que pedía el leader

- **Sesión tras el cambio:** correcta con cookie y con token. Sin el guardado del token en `auth-client.ts`, UI:159 falla.
- **Tarjeta oculta:** solo OIDC, modo local, cargando y error, probados.
- **Mensajes en inglés:** no llegan al usuario. La tarjeta solo usa el estado y el código del error; mostrar `error.message` rompe 3 tests.
- **`account-link-section.test.tsx`, de 0 a 1 petición:** no se ha debilitado. La única petición es la de la tarjeta nueva. El test falla si la sección OIDC pide las cuentas sin proveedor (2 en vez de 1) y si aparece en la app.
- **Demás tests modificados:** solo declaran `GET /auth/list-accounts` o añaden casos; no se ha quitado ninguna aserción.

## Qué he verificado

- Leído: spec, informe, diff completo, ficheros nuevos, el `changePassword` de Better Auth 1.7.7 y su regla de rate limit (10 s, 3 peticiones).
- Ejecutado en una copia del scratchpad, de uno en uno y con `--maxWorkers=4`: `change-password` (6 tests), `wrong-password` y `api-tokens` (33), y tarjeta, sección OIDC y modo local (52), todos en verde.
- 17 mutaciones en esa copia: 16 detectadas en la primera revisión; la otra era el hallazgo 1, ahora detectada.
- Segunda revisión: comparado el árbol con la copia de la primera. En `apps/`, `packages/`, `docker/` y `e2e/` solo cambia `change-password-section.test.tsx` (14 tests en verde en la copia); fuera, `progress/`. La fila R13 del informe es correcta.
- Capturas abiertas: `light-validation`, `dark-clean` y `mobile-dark-wrong-current`, sin defectos visibles.
- `pnpm harness --full`: no lo he ejecutado. He leído el registro del leader posterior al test nuevo (en verde: 961 tests de API y 1207 de web), y ningún fichero de `apps/`, `packages/`, `docker/` o `e2e/` es posterior a él.

**Sin verificar:** el E2E nuevo (leído, no ejecutado), la app en un teléfono y las otras 9 capturas.

## Avisos para el humano (no bloquean)

- R8: el test no comprueba los 10 s de la ventana, solo el máximo de 3. Es el valor por defecto de Better Auth; si una actualización lo cambiara, ningún test avisaría.
- El error general (429, 500 o red) no tiene captura; el informe ya lo dice.

## Cambios requeridos

Ninguno.
