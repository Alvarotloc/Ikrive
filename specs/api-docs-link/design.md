# Design — api-docs-link

## Comprobado en el código

| Pregunta | Respuesta |
|---|---|
| ¿`/api/docs` se puede desactivar? | No. `openapiRoutes` se registra siempre en `apps/api/src/app.ts`, sin variable de configuración. El enlace no necesita condición. |
| ¿Exige sesión? | No: la página, sus recursos y `/api/openapi.json` son públicos (#118 R11). Que el navegador del sistema no comparta la sesión de la app no impide leerla; para «Try it out» se pega el token en **Authorize**. |
| ¿La intercepta el service worker? | No. `navigateFallbackDenylist: [API_PATH]` (`/^\/api\//`, `features/pwa/config.ts`) y sin `runtimeCaching`. |
| ¿Y el fallback de la SPA? | No. La ruta existe en Fastify, y el `setNotFoundHandler` solo sirve `index.html` fuera de `/api`. En desarrollo, Vite hace proxy de `/api`. |
| URL del servidor | `apiUrl('/api/docs')` de `lib/server.ts`: ruta relativa en la web, `<servidor>/api/docs` en modo servidor. |
| Abrir el navegador del sistema | `openInBrowser(url)` de `lib/native-browser.ts` (`@capacitor/browser`, Custom Tabs), ya usado por el login OIDC. Sin dependencias nuevas. |
| Modo local | La tarjeta no se muestra: `{!local && <ApiTokensSection />}` en `routes/_app/settings.tsx`. En nativo con servidor, `requireServer` garantiza que hay URL. |

No hace falta tocar la API.

## Archivos (solo `apps/web` y docs)

| Archivo | Cambio |
|---|---|
| `src/features/api-tokens/api-tokens-section.tsx` | Componente interno `ApiDocsLink`, pintado en `CardHeader` bajo la descripción |
| `src/i18n/locales/{es,en}.json` | Cuatro claves en `apiTokens` |
| `src/lib/native-browser.ts` | Solo el comentario: ya no es exclusivo del login OIDC |
| `src/features/api-tokens/api-tokens-section.test.tsx` | Tests del enlace en web y en nativo |
| `src/features/mobile/local-mode.test.tsx` | Aserción de que el enlace no está |
| `docs/api.md`, `CHANGELOG.md` | Una frase en cada uno |

Sin cambios de BD, de contrato HTTP ni de `packages/shared`.

## Componente

```tsx
function ApiDocsLink() {
  const { t } = useTranslation();
  const native = isNativeApp();
  const url = apiUrl('/api/docs');
  // <a href={url} target="_blank" rel="noopener noreferrer" onClick={native ? openNative : undefined}>
  //   {t('apiTokens.docs')} <ExternalLink aria-hidden />
  //   <span className="sr-only"> {t(native ? 'apiTokens.docsInBrowser' : 'apiTokens.docsInNewTab')}</span>
  // </a>
}
```

`openNative` hace `event.preventDefault()`, carga `@/lib/native-browser` con `import()` (nunca estático: `native-only.test.ts`) y llama a `openInBrowser(url)`. Si algo rechaza, `toast.error(t('apiTokens.docsError'))`.

## Textos

| Clave (`apiTokens.`) | es | en |
|---|---|---|
| `docs` | Ver la documentación de la API | View the API documentation |
| `docsInNewTab` | (se abre en una pestaña nueva) | (opens in a new tab) |
| `docsInBrowser` | (se abre en el navegador) | (opens in the browser) |
| `docsError` | No se ha podido abrir la documentación | Could not open the documentation |

## UI y accesibilidad

- Enlace de texto con el estilo de `ServerLink` (`font-semibold text-foreground underline-offset-4`), pero con `underline` fijo en vez de `hover:underline`: subrayado siempre para que se reconozca sin pasar el puntero, y foco visible. Usa tokens, así que vale en claro y oscuro; en móvil ocupa su propia línea.
- El icono `ExternalLink` (lucide) avisa a quien ve la pantalla; el texto `sr-only`, a los lectores de pantalla.
- No depende de datos: se ve igual con la lista de tokens cargando, vacía o con error.

## Alternativas descartadas

- **Solo `<a target="_blank">` también en nativo**, como los enlaces a Google y Outlook Calendar. El bridge de Capacitor manda las navegaciones a otro host al navegador con `ACTION_VIEW`. Es menos código, pero depende de un comportamiento implícito, un test de componente no puede comprobarlo y, si falla, no avisa. `specs/oidc-login-web/design.md` (D1) lo descartó por lo mismo.
- **Mostrar Swagger UI dentro de la SPA.** Añade un bundle grande a la web y duplica la página de #118.

## Decisiones a validar

1. **Custom Tab como «navegador del sistema».** Se abre sobre la app con el navegador predeterminado y se vuelve con Atrás, igual que el login OIDC. No abre el navegador como aplicación aparte.
2. **Posición:** bajo la descripción de la tarjeta, visible antes de crear un token, y no solo junto al token recién creado.

## Riesgos

- **Servidor anterior a #118.** `/api/docs` aún no está en ninguna versión etiquetada (la última es v0.4.0). Una app nueva contra un servidor viejo abrirá un 404 en JSON. Se acepta: comprobarlo antes exigiría una petición extra para un caso temporal.
- **Servidor con subruta** (`https://host/ikrive`). El enlace sería correcto, pero la página de #118 pide sus recursos en `/api/docs/…` absoluto y no cargaría si el proxy solo publica la subruta. Arreglarlo es un cambio en la API, fuera de esta feature.
- La apertura real de la Custom Tab no la cubre ningún test automático. Se puede comprobar a mano con la APK de depuración; no bloquea.

## Fuera de alcance

Cambios en `/api/docs` (idioma, tema, subrutas), enlace a la guía `docs/api.md` y enlaces desde otras pantallas.
