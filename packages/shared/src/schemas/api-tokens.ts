import { z } from 'zod';

/** Body of `POST /me/api-tokens`; without `expiresInDays` the token never expires. */
export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1).max(100),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateApiToken = z.input<typeof createApiTokenSchema>;

/** A personal API token as listed: never includes its value. */
export const apiTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
});
export type ApiToken = z.infer<typeof apiTokenSchema>;

/** Response of creating a token: the only time its value is returned. */
export const apiTokenSecretSchema = apiTokenSchema.extend({ token: z.string() });
export type ApiTokenSecret = z.infer<typeof apiTokenSecretSchema>;
