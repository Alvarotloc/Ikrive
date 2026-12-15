import {
  createMaintenanceRecordSchema,
  idParamSchema,
  maintenanceRecordParamsSchema,
  maintenanceRecordSchema,
  maintenanceSpendingSchema,
  updateMaintenanceRecordSchema,
} from '@ikrive/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { NO_CONTENT } from '../../lib/openapi';
import { currentUser } from '../../plugins/auth';
import type { MaintenanceService } from './service';

export const maintenanceRoutes: FastifyPluginAsyncZod<{ service: MaintenanceService }> = async (
  app,
  { service },
) => {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '/vehicles/:id/maintenance',
    {
      schema: {
        params: idParamSchema,
        response: { 200: z.array(maintenanceRecordSchema).describe('Mantenimientos del vehículo') },
      },
    },
    async (request) => service.list(currentUser(request).id, request.params.id),
  );

  app.post(
    '/vehicles/:id/maintenance',
    {
      schema: {
        params: idParamSchema,
        body: createMaintenanceRecordSchema,
        response: { 201: maintenanceRecordSchema.describe('Mantenimiento creado') },
      },
    },
    async (request, reply) =>
      reply.status(201).send(service.create(currentUser(request).id, request.params.id, request.body)),
  );

  // Static segment: find-my-way matches it before `/:recordId`.
  app.get(
    '/vehicles/:id/maintenance/spending',
    {
      schema: {
        params: idParamSchema,
        response: { 200: maintenanceSpendingSchema.describe('Gasto en mantenimiento del vehículo') },
      },
    },
    async (request) => service.spending(currentUser(request).id, request.params.id),
  );

  app.get(
    '/vehicles/:id/maintenance/:recordId',
    {
      schema: {
        params: maintenanceRecordParamsSchema,
        response: { 200: maintenanceRecordSchema.describe('El mantenimiento') },
      },
    },
    async (request) => {
      const { id, recordId } = request.params;
      return service.get(currentUser(request).id, id, recordId);
    },
  );

  app.patch(
    '/vehicles/:id/maintenance/:recordId',
    {
      schema: {
        params: maintenanceRecordParamsSchema,
        body: updateMaintenanceRecordSchema,
        response: { 200: maintenanceRecordSchema.describe('Mantenimiento actualizado') },
      },
    },
    async (request) => {
      const { id, recordId } = request.params;
      return service.update(currentUser(request).id, id, recordId, request.body);
    },
  );

  app.delete(
    '/vehicles/:id/maintenance/:recordId',
    { schema: { params: maintenanceRecordParamsSchema, response: { 204: NO_CONTENT } } },
    async (request, reply) => {
      const { id, recordId } = request.params;
      await service.remove(currentUser(request).id, id, recordId);
      return reply.status(204).send();
    },
  );
};
