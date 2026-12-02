import { describe, expect, it } from 'vitest';
import { createTestQueryClient, mockApi } from '@/test/render';
import { authConfigQuery, oidcLinkedQuery } from './queries';

const notFound = { status: 404, body: { type: 'about:blank', title: 'Not Found', status: 404 } };

describe('OIDC queries', () => {
  it.each([
    ['a provider', { body: { oidc: { name: 'Authentik' } } }, { oidc: { name: 'Authentik' } }],
    ['no provider', { body: { oidc: null } }, { oidc: null }],
    ['an older server (404)', notFound, { oidc: null }],
    ['an unexpected body', { body: { oidc: 'yes' } }, { oidc: null }],
  ])('reads the auth config: %s', async (_case, response, expected) => {
    mockApi({ 'GET /public/auth-config': response });

    expect(await createTestQueryClient().fetchQuery(authConfigQuery)).toEqual(expected);
  });

  it('fails to read the auth config when the server fails', async () => {
    mockApi({ 'GET /public/auth-config': { status: 500, body: { message: 'boom' } } });

    await expect(createTestQueryClient().fetchQuery(authConfigQuery)).rejects.toThrow();
  });

  it.each([
    ['only a password', [{ providerId: 'credential' }], false],
    ['an OIDC identity', [{ providerId: 'credential' }, { providerId: 'oidc' }], true],
    ['no account', [], false],
  ])('tells whether the account is linked: %s', async (_case, accounts, linked) => {
    mockApi({ 'GET /auth/list-accounts': { body: accounts } });

    expect(await createTestQueryClient().fetchQuery(oidcLinkedQuery)).toBe(linked);
  });
});
