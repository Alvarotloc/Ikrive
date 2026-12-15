import { apiTokenSchema, apiTokenSecretSchema, createApiTokenSchema, idParamSchema } from '@ikrive/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { currentUser } from '../../plugins/auth';
import type { ApiTokensService } from './service';

/** Management of the user's personal API tokens (session only: a token cannot manage tokens). */
export const apiTokensRoutes: FastifyPluginAsyncZod<{ service: ApiTokensService }> = async (
  app,
  { service },
) => {
  // `preValidation`, not `preHandler`: Fastify validates the body before `preHandler`, and requests
  // without a session or with a token must get 401/403, never a 400.
  app.addHook('preValidation', app.requireSession);

  app.post(
    '/me/api-tokens',
    { schema: { body: createApiTokenSchema, response: { 201: apiTokenSecretSchema } } },
    async (request, reply) => reply.status(201).send(service.create(currentUser(request).id, request.body)),
  );

  app.get('/me/api-tokens', { schema: { response: { 200: z.array(apiTokenSchema) } } }, async (request) =>
    service.list(currentUser(request).id),
  );

  app.delete('/me/api-tokens/:id', { schema: { params: idParamSchema } }, async (request, reply) => {
    service.remove(currentUser(request).id, request.params.id);
    return reply.status(204).send();
  });
};
