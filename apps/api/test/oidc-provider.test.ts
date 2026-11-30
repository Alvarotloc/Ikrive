import { createHash } from 'node:crypto';
import { SignJWT, UnsecuredJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOidcDiscovery } from '../src/oidc/discovery';
import { createOidcProvider } from '../src/oidc/provider';
import { TEST_BASE_URL } from './helpers';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  createFakeIdp,
  type Endpoint,
  ISSUER,
  signEs256,
  signRs256,
} from './oidc-provider';

const CODE_VERIFIER = 'v'.repeat(64);
const NONCE = 'the-nonce';
const REDIRECT_URI = `${TEST_BASE_URL}/api/auth/callback/oidc`;

async function setup(metadata: Record<string, unknown> = {}, timeouts?: { jwksMs: number; tokenMs: number }) {
  const idp = createFakeIdp();
  idp.metadata = { ...idp.metadata, ...metadata };
  const log = { warn: vi.fn() };
  const discovery = createOidcDiscovery({ issuerUrl: ISSUER, fetch: idp.fetch, log });
  await discovery.refresh();
  const provider = createOidcProvider({
    config: { issuerUrl: ISSUER, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, providerName: 'Fake' },
    discovery,
    fetch: idp.fetch,
    log,
    timeouts,
  });
  async function exchange() {
    const url = await provider.createAuthorizationURL({
      state: 'state',
      codeVerifier: CODE_VERIFIER,
      redirectURI: REDIRECT_URI,
      idTokenNonce: NONCE,
    });
    const code = new URL(idp.authorize(url.toString())).searchParams.get('code') ?? '';
    return provider.validateAuthorizationCode({
      code,
      codeVerifier: CODE_VERIFIER,
      redirectURI: REDIRECT_URI,
    });
  }
  const userInfo = async (raw: Record<string, unknown> | undefined) =>
    provider.getUserInfo({ raw, expectedIdTokenNonce: NONCE });
  return { idp, log, provider, exchange, userInfo };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OIDC provider', () => {
  it('aborts hanging token, JWKS and userinfo requests', async () => {
    for (const endpoint of ['token', 'jwks', 'userinfo'] satisfies Endpoint[]) {
      const { idp, log, exchange, userInfo } = await setup({}, { jwksMs: 20, tokenMs: 20 });
      // Without an email in the id_token, userinfo is needed.
      idp.claims = { sub: 'subject-1' };
      idp.hanging.add(endpoint);
      const tokens = await exchange();
      if (endpoint === 'token') expect(tokens).toBeNull();
      else expect(await userInfo(tokens?.raw)).toBeNull();
      expect(idp.requests.at(-1)?.endpoint).toBe(endpoint);
      expect(log.warn).toHaveBeenCalledTimes(1);
      expect(log.warn.mock.calls[0]?.[0].reason).toMatch(/timeout|timed out/);
    }
  });

  it.each(['token', 'userinfo'] satisfies Endpoint[])('does not follow redirects of %s', async (endpoint) => {
    const { idp, log, exchange, userInfo } = await setup();
    // Without an email in the id_token, userinfo is needed.
    idp.claims = { sub: 'subject-1' };
    idp.redirecting.add(endpoint);
    const tokens = await exchange();
    if (endpoint === 'token') expect(tokens).toBeNull();
    else expect(await userInfo(tokens?.raw)).toBeNull();
    expect(idp.followed).toEqual([]);
    expect(idp.requests.filter((request) => request.endpoint === endpoint)).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it('gives 5 s to JWKS and 10 s to the token endpoint and userinfo', async () => {
    const { idp, exchange, userInfo } = await setup();
    idp.claims = { sub: 'subject-1' };
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await userInfo((await exchange())?.raw);
    expect(idp.requests.map(({ endpoint }) => endpoint)).toEqual(['discovery', 'token', 'jwks', 'userinfo']);
    expect(timeout.mock.calls).toEqual([[10_000], [5_000], [10_000]]);
  });

  it('authenticates at the token endpoint with the announced method', async () => {
    const cases: [string[] | undefined, 'basic' | 'post'][] = [
      [undefined, 'basic'],
      [['client_secret_basic'], 'basic'],
      [['client_secret_post', 'client_secret_basic'], 'basic'],
      [['client_secret_post'], 'post'],
    ];
    for (const [methods, expected] of cases) {
      const { idp, exchange } = await setup({ token_endpoint_auth_methods_supported: methods });
      const tokens = await exchange();
      expect(tokens?.raw?.id_token).toEqual(expect.any(String));
      // Nothing that Better Auth could store.
      expect(Object.keys(tokens ?? {})).toEqual(['raw']);
      const request = idp.requests.find(({ endpoint }) => endpoint === 'token');
      expect(request?.headers.has('authorization')).toBe(expected === 'basic');
      expect(request?.body.get('client_secret')).toBe(expected === 'basic' ? null : CLIENT_SECRET);
    }
  });

  it('falls back to RS256', async () => {
    const cases: [string[] | undefined, typeof signRs256, boolean][] = [
      [undefined, signRs256, true],
      [undefined, signEs256, false],
      [['ES256'], signEs256, true],
      [['ES256'], signRs256, false],
      [['none', 'HS256'], signRs256, false],
    ];
    for (const [algorithms, sign, accepted] of cases) {
      const { idp, exchange, userInfo } = await setup({ id_token_signing_alg_values_supported: algorithms });
      idp.sign = sign;
      const result = await userInfo((await exchange())?.raw);
      expect(Boolean(result), `${algorithms} ${sign.name}`).toBe(accepted);
    }
  });

  it('never looks for the key of a symmetric or unsigned id_token', async () => {
    for (const token of [
      new UnsecuredJWT({ sub: 'subject-1' }).encode(),
      await new SignJWT({ sub: 'subject-1' })
        .setProtectedHeader({ alg: 'HS256' })
        .sign(new TextEncoder().encode(CLIENT_SECRET)),
    ]) {
      const { idp, log, userInfo } = await setup({
        id_token_signing_alg_values_supported: ['RS256', 'HS256', 'none'],
      });
      expect(await userInfo({ id_token: token })).toBeNull();
      expect(idp.requests.map(({ endpoint }) => endpoint)).toEqual(['discovery']);
      expect(log.warn.mock.calls[0]?.[0].reason).toContain('"alg"');
    }
  });

  it('keeps the query of the authorization endpoint and ignores what is not its own', async () => {
    const { provider } = await setup();
    const url = await provider.createAuthorizationURL({
      state: 'state',
      codeVerifier: CODE_VERIFIER,
      redirectURI: REDIRECT_URI,
      idTokenNonce: NONCE,
      scopes: ['offline_access'],
      additionalParams: { prompt: 'none' },
    });
    expect(url.searchParams.get('tenant')).toBe('1');
    expect(url.searchParams.get('scope')).toBe('openid profile email');
    expect(url.searchParams.has('prompt')).toBe(false);
    const challenge = createHash('sha256').update(CODE_VERIFIER).digest('base64url');
    expect(url.searchParams.get('code_challenge')).toBe(challenge);
  });

  it('does not accept id tokens from the client', async () => {
    expect((await setup()).provider.idToken).toBeUndefined();
  });

  it('logs rejections without the code, the tokens or the secret', async () => {
    const { idp, log, exchange, userInfo } = await setup();
    const tokens = await exchange();
    await userInfo({ ...tokens?.raw, id_token: `${tokens?.raw?.id_token}x` });
    idp.failing.set('token', 400);
    expect(await exchange()).toBeNull();
    expect(log.warn).toHaveBeenCalledTimes(2);
    const output = JSON.stringify(log.warn.mock.calls);
    for (const secret of [...idp.issued, CLIENT_SECRET, NONCE]) expect(output).not.toContain(secret);
  });
});
