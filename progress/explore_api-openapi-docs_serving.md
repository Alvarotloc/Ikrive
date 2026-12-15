# Exploración: servir la página de referencia OpenAPI desde la instancia

> Informe de un agente Explore (solo lectura) para #118 api-openapi-docs.

## 1. Servido estático de la SPA, fallback y proxy de desarrollo
- **Producción:** `apps/api/src/plugins/static-spa.ts:13-22` registra `@fastify/static` con `wildcard: false` y raíz `WEB_DIST_DIR` (`/app/public` en la imagen). Solo `sw.js`, `manifest.webmanifest` e `index.html` llevan `cache-control: no-cache`. Se registra en `apps/api/src/app.ts:314-315`, después del plugin `/api` (`app.ts:276-311`).
- **Fallback de la SPA:** el manejador de not-found (`app.ts:317-326`) envía `index.html` solo para un `GET` con `!isApiRequest(url)`. `isApiRequest` es `url.startsWith('/api/')` (`apps/api/src/lib/http.ts:24`). El resto de rutas `/api/*` sin coincidencia devuelven un 404 problem+json.
- **Desarrollo:** `apps/web/vite.config.ts` define `server.proxy: { '/api': 'http://localhost:3000' }`. Vite sirve en el puerto 5173.
- **Service worker:** `apps/web/src/features/pwa/config.ts:21,76-77` define `navigateFallback: 'index.html'` con `navigateFallbackDenylist: [/^\/api\//]`.
- **Colisiones:** ninguna. `/api/docs` y `/api/openapi.json` se registran explícitamente, así que el fallback no los toca, el proxy de Vite los reenvía en desarrollo y el SW no intercepta esas navegaciones. Los recursos de la página también deben vivir bajo `/api/...`, por ejemplo `/api/docs/*`.

## 2. Helmet / CSP
- `app.ts:105-110` usa los valores por defecto de `@fastify/helmet` con dos excepciones: `style-src 'self' 'unsafe-inline'` e `img-src 'self' data: blob:`.
- Por defecto (helmet 8):
  - `script-src 'self'`, sin `'unsafe-inline'` ni nonce;
  - `default-src 'self'` y `connect-src` hereda `'self'`;
  - `font-src 'self' https: data:`;
  - `object-src 'none'` y `script-src-attr 'none'`;
  - `upgrade-insecure-requests`.
- **No hay nonces** (`enableCSPNonces` no se usa).
- Consecuencias para la página de referencia:
  - Los scripts de arranque en línea se bloquean, así que la inicialización debe ir en un `.js` servido. Esto afecta a Scalar (`data-configuration` o `createApiReference`), a Swagger UI (`SwaggerUIBundle`) y a Redoc (`Redoc.init`).
  - Los estilos en línea y las imágenes `data:` ya están permitidos.
  - Las fuentes de Scalar (fonts.scalar.com) hay que desactivarlas.
  - Redoc necesita `worker-src blob:`, que ahora no está permitido.
- **Precedente de CSP por ruta:** `apps/api/src/modules/attachments/routes.ts:48` sustituye la cabecera CSP de helmet en sus respuestas.

## 3. Límite de peticiones y autenticación
- **Límite global:** 300/min en `app.ts:113-120`. Su `allowList: (req) => !isApiRoute(req)` usa la URL de la ruta coincidente (`lib/http.ts:27`), así que `/api/docs` y `/api/openapi.json` contarían. Se pueden excluir con `config: { rateLimit: false }` o dejarlos así.
- **Límites por ruta ya existentes:** 10/min en `reports/routes.ts:15` y en `report-shares/routes.ts:66`.
- **Autenticación:** no hay ningún hook global sobre `/api/*`; cada módulo la activa con `app.addHook('preHandler', app.authenticate)`, por ejemplo `expenses/routes.ts:17` o `stats/routes.ts:7`.
  - `admin/routes.ts:20` usa `requireAdmin`.
  - `apps/api/src/plugins/auth.ts:70-93` define `authenticate` (token Bearer `ikv_` o sesión), `requireSession` y `requireAdmin`.
  - `health/routes.ts` y el informe público son públicos.
  - Un plugin nuevo de docs es público por defecto.

## 4. Imagen Docker
- `docker/Dockerfile` tiene tres etapas:
  1. **build:** construye la web y la API con tsup, que lo empaqueta todo salvo los `RUNTIME_EXTERNALS = better-sqlite3, sharp, pdfkit` (`apps/api/tsup.config.ts:14`).
  2. **natives:** instala solo esos paquetes nativos y los recorta con `docker/prune-runtime.mjs`.
  3. **runtime:** la imagen final.
- Un paquete de UI (`@scalar/api-reference`, `swagger-ui-dist`) **no** estaría en `node_modules` en tiempo de ejecución. Opciones:
  - (a) Copiar el JS/CSS standalone a `apps/api/dist/` desde `writeRuntimeFiles()` (`tsup.config.ts:62-77`), igual que ya se hace con las fuentes de `@fontsource`.
  - (b) Meterlo en el build de la web, aunque quedaría fuera de `/api` y el SW podría precachearlo.
  - (c) Añadirlo a `RUNTIME_EXTERNALS`, que pesa más.
- **Guardia de tamaño:** `docker/image-size.mjs` falla por encima de 250 MB y corre en CI (`.github/workflows/ci.yml:88-89`). `docs/PLAN.md:71` registra 233,4 MB (amd64) y 228,0 MB (arm64), así que el margen es de unos 16 MB.
  - El bundle standalone de Scalar ocupa unos 3-4 MB.
  - `swagger-ui-dist` completo ocupa unos 10 MB; bastaría con copiar el bundle y el CSS.
- **Smoke test:** `docker/smoke.mjs` es el sitio para añadir una comprobación de `/api/openapi.json` o `/api/docs`.

## 5. Docs, README y CHANGELOG
- **`docs/` (en español):**
  - para usuarios: `self-hosting.md` y `mobile.md`;
  - internos: `PLAN.md`, `sdd.md` y `verification.md`.
- Un `docs/api.md` nuevo («API e integraciones (Home Assistant)») encaja junto a `mobile.md`; ningún documento actual habla de los tokens.
- **README:**
  - `README.md` está en inglés y tiene una lista de enlaces a docs en `README.md:49-57`, con la nota de que la guía está en español;
  - `README.es.md` también existe.
  - Hay que añadir el enlace en ambos.
- **CHANGELOG.md:** está en español, sigue Keep a Changelog y tiene `## [Unreleased]` → `### Added` (`CHANGELOG.md:7`). Su primera entrada ya son los tokens y menciona Home Assistant.

## 6. Tarjeta «Tokens de API» en la web
- La tarjeta está en `apps/web/src/features/api-tokens/api-tokens-section.tsx:45-68`. Se renderiza con `{!local && <ApiTokensSection />}` (`apps/web/src/routes/_app/settings.tsx:203`).
- La descripción (`apps/web/src/i18n/locales/es.json:666-668` y `en.json`) ya menciona Home Assistant y `Authorization: Bearer`. El enlace a las docs encaja en `CardDescription`.
- **App nativa (Capacitor):** el origen de la página no es el servidor, así que el enlace debe construirse con la URL del servidor configurado (`apps/web/src/lib/server.ts`) y abrirse fuera de la app. En la web basta con `<a href="/api/docs" target="_blank">`.
