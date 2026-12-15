import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { createDocsAssets, type DocsAssetFile } from '../../lib/docs-assets';

/**
 * Reference page. Every resource comes from `/api/docs/` and the start-up lives in `init.js`: the CSP
 * (`script-src 'self'`, no nonces) blocks inline scripts.
 */
const PAGE = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ikrive API</title>
<link rel="stylesheet" href="/api/docs/swagger-ui.css">
</head>
<body>
<div id="swagger-ui"></div>
<script src="/api/docs/swagger-ui-bundle.js"></script>
<script src="/api/docs/init.js"></script>
</body>
</html>
`;

/** `validatorUrl: null`: no request to validator.swagger.io. */
const INIT = `window.ui = SwaggerUIBundle({
  url: '/api/openapi.json',
  dom_id: '#swagger-ui',
  validatorUrl: null,
  deepLinking: true,
  persistAuthorization: false,
});
`;

const ASSET_CACHE = 'public, max-age=3600';

/** OpenAPI document and its reference page (Swagger UI). Public: the code is open and `/health` already tells the version. */
export const openapiRoutes: FastifyPluginAsyncZod = async (app) => {
  const assets = createDocsAssets();
  const sendAsset =
    (file: DocsAssetFile, type: string) => async (_request: FastifyRequest, reply: FastifyReply) =>
      reply.type(type).header('cache-control', ASSET_CACHE).send(assets(file));

  app.get('/openapi.json', async () => app.swagger());

  app.get('/docs', async (_request, reply) => reply.type('text/html; charset=utf-8').send(PAGE));

  app.get('/docs/init.js', async (_request, reply) =>
    reply.type('text/javascript; charset=utf-8').send(INIT),
  );

  app.get('/docs/swagger-ui-bundle.js', sendAsset('swagger-ui-bundle.js', 'text/javascript; charset=utf-8'));

  app.get('/docs/swagger-ui.css', sendAsset('swagger-ui.css', 'text/css; charset=utf-8'));
};
