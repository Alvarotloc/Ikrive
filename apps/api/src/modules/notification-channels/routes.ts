import {
  createNotificationChannelSchema,
  idParamSchema,
  notificationChannelSchema,
  notificationChannelTestResultSchema,
  updateNotificationChannelSchema,
} from '@ikrive/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { NO_CONTENT } from '../../lib/openapi';
import { currentUser } from '../../plugins/auth';
import type { NotificationChannelsService } from './service';

export const notificationChannelsRoutes: FastifyPluginAsyncZod<{
  service: NotificationChannelsService;
}> = async (app, { service }) => {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '/notification-channels',
    { schema: { response: { 200: z.array(notificationChannelSchema).describe('Canales de notificación') } } },
    async (request) => service.list(currentUser(request).id),
  );

  app.post(
    '/notification-channels',
    {
      schema: {
        body: createNotificationChannelSchema,
        response: { 201: notificationChannelSchema.describe('Canal creado') },
      },
    },
    async (request, reply) => reply.status(201).send(service.create(currentUser(request).id, request.body)),
  );

  app.patch(
    '/notification-channels/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateNotificationChannelSchema,
        response: { 200: notificationChannelSchema.describe('Canal actualizado') },
      },
    },
    async (request) => service.update(currentUser(request).id, request.params.id, request.body),
  );

  app.delete(
    '/notification-channels/:id',
    { schema: { params: idParamSchema, response: { 204: NO_CONTENT } } },
    async (request, reply) => {
      service.remove(currentUser(request).id, request.params.id);
      return reply.status(204).send();
    },
  );

  app.post(
    '/notification-channels/:id/test',
    {
      config: {
        // Per user, so after `authenticate`: the IP comes from a header that a client may forge, and an
        // email channel of an account with somebody else's address would fill their mailbox.
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
          hook: 'preHandler',
          keyGenerator: (request) => currentUser(request).id,
        },
      },
      schema: {
        params: idParamSchema,
        response: { 200: notificationChannelTestResultSchema.describe('Resultado del envío de prueba') },
      },
    },
    async (request) => service.test(currentUser(request).id, request.params.id),
  );
};
