import { describe, expect, it } from 'vitest';
import { createTestQueryClient, mockApi } from '@/test/render';
import { hasPasswordQuery } from './queries';

describe('account queries', () => {
  it.each([
    ['only a password', [{ providerId: 'credential' }], true],
    ['a password and OIDC', [{ providerId: 'oidc' }, { providerId: 'credential' }], true],
    ['only OIDC', [{ providerId: 'oidc' }], false],
  ])('tells whether the account has a password: %s', async (_case, accounts, hasPassword) => {
    mockApi({ 'GET /auth/list-accounts': { body: accounts } });

    expect(await createTestQueryClient().fetchQuery(hasPasswordQuery)).toBe(hasPassword);
  });
});
