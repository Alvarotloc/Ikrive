# Review: #125 password-reset-email

**Veredicto:** APPROVED

Sin hallazgos bloqueantes. Hay un aviso de seguridad menor que conviene decidir en Gate 2 (aviso 1).

## Trazabilidad requirements ↔ tests

He abierto y leído cada test. **API** = `apps/api/test/password-reset.test.ts`; **pedir**, **restablecer** y **login** = `{forgot-password-page,reset-password-page,login-page}.test.tsx` en `apps/web/src/features/auth/`. «Mutado» = rompí ese comportamiento en una copia fuera del repo y el test falló.

- R1, R3: [x] `apps/api/test/disabled-paths.test.ts:164` (lista exacta de rutas cerradas en 4 modos; R3 mutado)
- R2: [x] `apps/api/test/auth-config.test.ts:50` (con y sin SMTP)
- R4, R14, R15: [x] API:90 (destinatario, enlace exacto, contraseña antigua 401, token gastado o inexistente 400, dos usos a la vez) y API:163 (caducidad, mutado)
- R5: [x] API:243 (estado, cuerpo y cabeceras en 5 tipos de cuenta), API:287
- R6: [x] API:243 (300 ms, mutado), API:279 (SMTP mudo, mutado)
- R7: [x] API:287 (motivo, sin dirección ni `token=`, fila borrada; borrado mutado)
- R8: [x] API:306 (mutado)
- R9: [x] API:317 (mutado)
- R10: [x] API:347 (mutado)
- R11: [x] API:180 y API:123 (barra final de `BASE_URL`, mutado)
- R12: [x] `apps/api/src/password-reset/messages.test.ts`, API:123
- R13, R22: [x] API:428 (R22 mutado de 10 a 11)
- R16: [x] API:147 (7 y 129; el token sigue valiendo)
- R17, R18, R23: [x] API:377 (R17 y R18 mutados)
- R19: [x] API:328 (también tras reactivar, mutado)
- R20: [x] API:205 (el hash no sirve como token, mutado)
- R21: [x] API:219 (nivel `trace` y `console`; comprueba que ambos se capturan)
- R24: [x] API:409
- R25, R26: [x] login:197, login:215, login:223; `apps/web/src/features/oidc/queries.test.tsx`
- R27: [x] pedir:32
- R28: [x] pedir:59, pedir:71, pedir:81
- R29: [x] restablecer:58
- R30: [x] restablecer:71
- R31: [x] restablecer:90, restablecer:97
- R32: [x] restablecer:125
- R33: [x] restablecer:164
- R34: [x] `apps/web/src/features/mobile/local-mode.test.tsx:254`
- R35: [x] `apps/web/src/i18n/locales.test.ts:35` y `messages.test.ts`

## Tasks

- T1..T20: [x]

## Checkpoints

- C1: [x] `pnpm harness` en verde, una feature activa y rama correcta
- C2: [x]
- C3: [x] Fuera de la tabla de `design.md` solo hay comentarios (`require-server.ts`, `oidc/queries.ts`), `forgot-password-link.tsx`, `routeTree.gen.ts` (generado) y lo que piden las tasks
- C4: [x] El servicio va en `src/password-reset/`, como fija el design aprobado. Sin cambios de esquema
- C5: [x]
- C6: [x] No repetí `pnpm harness --full`: el log del leader (13:13) está en verde y es posterior al último cambio de código. API 1009 tests, web 1276, shared 389. Capturas revisadas: escritorio claro y móvil oscuro
- C7: [x] `docs/PLAN.md` no necesita cambios: ya incluye la feature en la fase 11 y no se cierra ninguna fase

## Comprobado por mi cuenta

- **Tests que fallan de verdad:** 15 mutaciones de la API en 2 tandas. Todas hicieron fallar el test previsto. Las de la web no las muté: las revisé leyendo.
- **Variantes de la ruta** por socket real (`x/../`, barra final, `%2D`, mayúsculas, `//`, URL absoluta): las que llegan a la petición tardan 300 ms o más, y las demás dan 404 sin mirar la cuenta. Ninguna de las 6 variantes de `GET /reset-password/:token` llega al endpoint.
- **Enumeración:** `redirectTo` relativo, correo en mayúsculas y cuerpos mal formados no distinguen si existe la cuenta.
- **Tope de 3:** el recuento y el borrado son síncronos, así que las peticiones simultáneas no lo superan.
- **Promesas:** el rechazo del envío se captura, también si falla el borrado del enlace.
- **Token:** va en el fragmento y en el cuerpo del POST. No aparece en los logs capturados.
- **SMTP falso:** la lógica no cambia al moverlo. Solo se añaden el puerto opcional y el error de `listen`; el cierre al acabar el test sigue igual.
- **E2E:** ejecuté solo `password-reset.spec.ts` y su `setup`, con un worker: 2 de 2. Ningún otro spec usa canales, correo ni `auth-config`, y con `REMINDERS_ENABLED=false` nadie más envía correo. No ejecuté el resto de la suite.
- **Desviaciones declaradas:** correctas. Leer otro enlace abierto en la misma pestaña es coherente con R29 y tiene test.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. **Un login simultáneo con la contraseña antigua puede sobrevivir al restablecimiento** (`apps/api/src/auth.ts:146`, R17). Si alguien inicia sesión con la antigua mientras se guarda la nueva, Better Auth puede validar la antigua y crear la sesión después de borrar las demás.
   - Reproducido: con el login lanzado entre 1 y 3 ms después del restablecimiento, la sesión quedó viva en 6 de 6 intentos. Lanzados a la vez, en 0 de 2.
   - No lo bloqueo porque exige conocer la contraseña antigua y acertar una ventana muy corta, y el login está limitado por IP. Viene del orden de operaciones de Better Auth.
   - `design.md` acepta que no haya transacción, pero no menciona este caso. Propongo una feature aparte que revise también el cambio de contraseña de #135, donde no lo he medido.
2. **Dos enlaces distintos usados a la vez responden 200 los dos** (medido). Ambos son de la misma cuenta y ya estaban en uso, así que no contradice R18.
3. **`docs/self-hosting.md`, «Recuperar la contraseña»**, no dice que quien controle el buzón puede tomar una cuenta registrada con esa dirección sin verificar. Está en los riesgos de `design.md`; vendría bien una frase.
4. **`.env.example:25`** sigue diciendo que SMTP sirve para ofrecer el correo como canal de avisos. Ahora activa también la recuperación.
5. **Pendiente de la CI o de una prueba manual:** el resto de la suite E2E con `SMTP_*`, la imagen Docker, un SMTP real y la app en Android.

## Cambios requeridos

Ninguno.
