import { clientConfigSchema } from '@ikrive/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

/** Read-only server configuration for the SPA. Its only consumer lives behind the login. */
export const clientConfigRoutes: FastifyPluginAsyncZod<{
  maxUploadMb: number;
  localBaseUrl: boolean;
  emailEnabled: boolean;
}> = async (app, { maxUploadMb, localBaseUrl, emailEnabled }) => {
  app.get(
    '/config',
    {
      preHandler: app.authenticate,
      schema: {
        response: { 200: clientConfigSchema.describe('Configuración del servidor para los clientes') },
      },
    },
    async () => ({ maxUploadMb, localBaseUrl, emailEnabled }),
  );
};
