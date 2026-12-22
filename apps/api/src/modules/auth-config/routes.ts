import { authConfigSchema } from '@ikrive/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { OidcDiscovery } from '../../oidc/discovery';

/** Public: what the login page needs to know before there is a session. */
export const authConfigRoutes: FastifyPluginAsyncZod<{
  oidc: { name: string; discovery: OidcDiscovery } | null;
  passwordReset: boolean;
}> = async (app, { oidc, passwordReset }) => {
  app.get(
    '/public/auth-config',
    { schema: { response: { 200: authConfigSchema } } },
    async (_request, reply) => {
      reply.header('cache-control', 'no-store');
      const available = Boolean(oidc?.discovery.current());
      // In the background: the login page never waits for the provider.
      if (oidc && !available) void oidc.discovery.refresh();
      return { oidc: oidc && available ? { name: oidc.name } : null, passwordReset };
    },
  );
};
