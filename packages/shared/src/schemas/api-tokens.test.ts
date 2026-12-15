import { describe, expect, it } from 'vitest';
import { createApiTokenSchema } from './api-tokens';

describe('createApiTokenSchema', () => {
  it('trims the name and accepts 1 to 100 characters', () => {
    expect(createApiTokenSchema.parse({ name: '  Home Assistant  ' })).toEqual({ name: 'Home Assistant' });
    expect(createApiTokenSchema.parse({ name: 'a' }).name).toBe('a');
    expect(createApiTokenSchema.parse({ name: 'a'.repeat(100) }).name).toHaveLength(100);
  });

  it('rejects an empty or 101-character name', () => {
    for (const name of ['', '   ', 'a'.repeat(101)]) {
      expect(createApiTokenSchema.safeParse({ name }).success).toBe(false);
    }
    expect(createApiTokenSchema.safeParse({}).success).toBe(false);
  });

  it('accepts no expiry and 1 or 365 days', () => {
    expect(createApiTokenSchema.parse({ name: 'x' }).expiresInDays).toBeUndefined();
    expect(createApiTokenSchema.parse({ name: 'x', expiresInDays: 1 }).expiresInDays).toBe(1);
    expect(createApiTokenSchema.parse({ name: 'x', expiresInDays: 365 }).expiresInDays).toBe(365);
  });

  it('rejects 0, 366 and 1.5 days', () => {
    for (const expiresInDays of [0, 366, 1.5]) {
      expect(createApiTokenSchema.safeParse({ name: 'x', expiresInDays }).success).toBe(false);
    }
  });
});
