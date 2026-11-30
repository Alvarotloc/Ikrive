import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';

/** Aborts each discovery request. */
export const DISCOVERY_TIMEOUT_MS = 5_000;
/** After a failure, the provider is not asked again until this time has passed. */
const RETRY_AFTER_MS = 30_000;

const httpUrl = z.url({ protocol: /^https?$/ });

const metadataSchema = z.object({
  issuer: z.string().min(1),
  authorization_endpoint: httpUrl,
  token_endpoint: httpUrl,
  jwks_uri: httpUrl,
  userinfo_endpoint: httpUrl.optional().catch(undefined),
  id_token_signing_alg_values_supported: z.array(z.string()).optional().catch(undefined),
  token_endpoint_auth_methods_supported: z.array(z.string()).optional().catch(undefined),
});
/** Discovery document of the provider, with only the fields used here. */
export type OidcMetadata = z.infer<typeof metadataSchema>;

export interface OidcDiscovery {
  /** Validated metadata, `null` while OIDC is not available. Never waits. */
  current(): OidcMetadata | null;
  /**
   * Metadata, reading it if needed: a single request at a time, and none until 30 s after a failure.
   * Never rejects.
   */
  refresh(): Promise<OidcMetadata | null>;
}

interface OidcDiscoveryDeps {
  issuerUrl: string;
  fetch: typeof globalThis.fetch;
  log: Pick<FastifyBaseLogger, 'warn'>;
  now?: () => number;
  timeoutMs?: number;
}

/** A failure whose message is ours, so it can be logged. */
class DiscoveryError extends Error {}

const trimSlash = (url: string) => url.replace(/\/$/, '');

/**
 * Discovery of the provider, kept in memory until the server restarts (the signing keys rotate apart).
 * It runs on demand: a provider that is down neither stops the start nor needs a restart to recover.
 */
export function createOidcDiscovery({
  issuerUrl,
  fetch,
  log,
  now = () => Date.now(),
  timeoutMs = DISCOVERY_TIMEOUT_MS,
}: OidcDiscoveryDeps): OidcDiscovery {
  let metadata: OidcMetadata | null = null;
  let pending: Promise<OidcMetadata | null> | null = null;
  let failedAt: number | null = null;

  async function read(): Promise<OidcMetadata> {
    const response = await fetch(`${trimSlash(issuerUrl)}/.well-known/openid-configuration`, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status !== 200) throw new DiscoveryError(`unexpected status ${response.status}`);
    const parsed = metadataSchema.safeParse(await response.json());
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join('.') || 'document');
      throw new DiscoveryError(`missing or invalid fields: ${[...new Set(fields)].join(', ')}`);
    }
    if (trimSlash(parsed.data.issuer) !== trimSlash(issuerUrl)) {
      throw new DiscoveryError('its issuer is not OIDC_ISSUER_URL');
    }
    return parsed.data;
  }

  async function attempt(): Promise<OidcMetadata | null> {
    try {
      metadata = await read();
      return metadata;
    } catch (error) {
      failedAt = now();
      // Only known texts: the message of other errors could carry anything of the response.
      const reason = error instanceof DiscoveryError ? error.message : describeFailure(error);
      log.warn({ reason }, 'OIDC is not available: the discovery document could not be read');
      return null;
    } finally {
      pending = null;
    }
  }

  return {
    current: () => metadata,
    async refresh() {
      if (metadata) return metadata;
      if (pending) return pending;
      if (failedAt !== null && now() - failedAt < RETRY_AFTER_MS) return null;
      pending = attempt();
      return pending;
    },
  };
}

/** Kind of an unexpected error, without its message. */
export function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  if (error.name === 'TimeoutError') return 'timeout';
  if (error instanceof SyntaxError) return 'the response is not JSON';
  const { cause } = error;
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string') return cause.code;
  return error.name;
}
