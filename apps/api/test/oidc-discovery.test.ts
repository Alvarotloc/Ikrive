import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOidcDiscovery } from '../src/oidc/discovery';
import { CLIENT_SECRET, createFakeIdp, ISSUER } from './oidc-provider';

type Deps = Partial<Parameters<typeof createOidcDiscovery>[0]>;

function setup(deps: Deps = {}) {
  const idp = createFakeIdp();
  const fetch = vi.fn<typeof globalThis.fetch>(idp.fetch);
  const log = { warn: vi.fn() };
  return { idp, fetch, log, discovery: createOidcDiscovery({ issuerUrl: ISSUER, fetch, log, ...deps }) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OIDC discovery', () => {
  it('reads the document once', async () => {
    const { discovery, fetch, idp } = setup();
    expect(discovery.current()).toBeNull();
    expect(await discovery.refresh()).toMatchObject({ issuer: ISSUER, jwks_uri: idp.metadata.jwks_uri });
    expect(await discovery.refresh()).toBe(discovery.current());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('aborts a hanging request', async () => {
    const { discovery, idp, log } = setup({ timeoutMs: 20 });
    idp.hanging.add('discovery');
    expect(await discovery.refresh()).toBeNull();
    expect(log.warn).toHaveBeenCalledWith({ reason: 'timeout' }, expect.any(String));
  });

  it('does not follow redirects', async () => {
    const { discovery, idp, log } = setup();
    idp.redirecting.add('discovery');
    expect(await discovery.refresh()).toBeNull();
    expect(idp.followed).toEqual([]);
    expect(idp.requests).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it('gives each request 5 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await setup().discovery.refresh();
    expect(timeout.mock.calls).toEqual([[5000]]);
  });

  it.each<[string, () => Response]>([
    ['404', () => new Response('{}', { status: 404 })],
    ['another 2xx', () => Response.json(createFakeIdp().metadata, { status: 203 })],
    ['not JSON', () => new Response('<html>', { status: 200 })],
    ['not an object', () => Response.json([])],
    ...(
      [
        ['another issuer', { issuer: 'https://evil.example.com' }],
        ['an issuer with two more slashes', { issuer: `${ISSUER}//` }],
        ['no issuer', { issuer: undefined }],
        ['no authorization endpoint', { authorization_endpoint: undefined }],
        ['no token endpoint', { token_endpoint: undefined }],
        ['no JWKS', { jwks_uri: undefined }],
        ['an authorization endpoint that is not http', { authorization_endpoint: 'javascript:alert(1)' }],
        ['a token endpoint that is not http', { token_endpoint: 'ftp://id.example.com/token' }],
        ['a JWKS that is not a URL', { jwks_uri: '/jwks' }],
      ] as const
    ).map(([name, change]): [string, () => Response] => [
      name,
      () => Response.json({ ...createFakeIdp().metadata, ...change }),
    ]),
  ])('rejects an invalid document: %s', async (_name, respond) => {
    const { discovery, log } = setup({ fetch: async () => respond() });
    expect(await discovery.refresh()).toBeNull();
    expect(discovery.current()).toBeNull();
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it('accepts an issuer differing in the trailing slash', async () => {
    for (const [issuerUrl, issuer] of [
      [ISSUER, `${ISSUER}/`],
      [`${ISSUER}/`, ISSUER],
    ] as const) {
      const { discovery, idp } = setup({ issuerUrl });
      idp.metadata = { ...idp.metadata, issuer };
      // The exact value of the provider: it is the one its tokens carry.
      expect((await discovery.refresh())?.issuer).toBe(issuer);
    }
  });

  it('retries once after 30 s with a single request in flight', async () => {
    let now = 1_000_000;
    const { discovery, idp, fetch } = setup({ now: () => now });
    idp.failing.set('discovery', 503);
    expect(await Promise.all([discovery.refresh(), discovery.refresh()])).toEqual([null, null]);
    expect(fetch).toHaveBeenCalledTimes(1);

    now += 29_999;
    expect(await discovery.refresh()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);

    now += 1;
    await Promise.all([discovery.refresh(), discovery.refresh()]);
    expect(fetch).toHaveBeenCalledTimes(2);

    now += 30_000;
    idp.failing.clear();
    const [first, second] = await Promise.all([discovery.refresh(), discovery.refresh()]);
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('logs failures without secrets', async () => {
    for (const failure of [
      async () => Response.json({ client_secret: CLIENT_SECRET, issuer: CLIENT_SECRET }),
      async () => new Response(CLIENT_SECRET, { status: 500 }),
      async () => new Response(CLIENT_SECRET),
      async () => {
        throw new TypeError(`fetch failed: ${CLIENT_SECRET}`, {
          cause: Object.assign(new Error(CLIENT_SECRET), { code: 'ECONNREFUSED' }),
        });
      },
    ]) {
      const { discovery, log } = setup({ fetch: failure });
      await discovery.refresh();
      expect(log.warn).toHaveBeenCalledTimes(1);
      const [details, message] = log.warn.mock.calls[0] ?? [];
      expect(details.reason).toEqual(expect.any(String));
      expect(JSON.stringify([details, message])).not.toContain(CLIENT_SECRET);
    }
  });
});
