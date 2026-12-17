# Requirements — api-docs-link

> Feature 131 (fase 10). Enlace desde la tarjeta «Tokens de API» de Ajustes a la página de referencia `/api/docs` (#118). Solo web (`apps/web`).
> «Enlace» = el enlace a la documentación de la API dentro de esa tarjeta. «Servidor configurado» = `getServerUrl()` (`lib/server.ts`).

## R1
MIENTRAS la SPA corre en la web, la tarjeta «Tokens de API» DEBE mostrar el enlace con `href="/api/docs"`, `target="_blank"` y `rel="noopener noreferrer"`.

## R2
MIENTRAS la app nativa usa un servidor configurado, la tarjeta «Tokens de API» DEBE mostrar el enlace con `href` igual a `<servidor configurado>/api/docs`.

## R3
CUANDO el usuario pulsa el enlace en la app nativa, el sistema DEBE abrir `<servidor configurado>/api/docs` en el navegador del sistema (`openInBrowser`) en lugar de la navegación por defecto del WebView.

## R4
SI el navegador del sistema no se puede abrir ENTONCES el sistema DEBE mostrar un toast con el error `apiTokens.docsError`.

## R5
El enlace DEBE indicar en su nombre accesible dónde se abre: «(se abre en una pestaña nueva)» en la web y «(se abre en el navegador)» en la app nativa.

## R6
MIENTRAS la app está en modo local («En este teléfono»), Ajustes NO DEBE mostrar el enlace.

## R7
El sistema DEBE tener los textos del enlace y de su error en `es.json` y en `en.json`.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| La tarjeta «Tokens de API» muestra un enlace a la documentación de la API, traducido en es y en | R1, R2, R5, R6, R7 |
| En la web el enlace apunta a /api/docs y se abre en una pestaña nueva | R1 |
| En la app nativa el enlace usa la URL del servidor configurado y se abre en el navegador del sistema | R2, R3, R4 |
| Un test de componente cubre el enlace en web y en nativo | R1, R2, R3 (T4, T5) |
| pnpm harness --full pasa en verde | Última task de `tasks.md` |
