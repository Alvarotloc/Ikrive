import { createHash } from 'node:crypto';
import type { OAuthProvider } from 'better-auth/oauth2';
import type { FastifyBaseLogger } from 'fastify';
import { createRemoteJWKSet, customFetch, errors, type JWTPayload, jwtVerify } from 'jose';
import { z } from 'zod';
import type { OidcConfig } from '../config';
import { describeFailure, type OidcDiscovery, type OidcMetadata } from './discovery';

export const OIDC_PROVIDER_ID = 'oidc';
const SCOPES = 'openid profile email';
const CLOCK_TOLERANCE_SECONDS = 60;
/** Asymmetric algorithms only: never `none` or the HS* ones, keyed with the client secret. */
const ALLOWED_ALGORITHMS = [
  ...['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512'],
  ...['ES256', 'ES384', 'ES512', 'EdDSA'],
];

export const JWKS_TIMEOUT_MS = 5_000;
/** Aborts each request to the token endpoint and to userinfo. */
export const TOKEN_TIMEOUT_MS = 10_000;

export interface OidcProviderDeps {
  config: OidcConfig;
  discovery: OidcDiscovery;
  fetch: typeof globalThis.fetch;
  log: Pick<FastifyBaseLogger, 'warn'>;
  timeouts?: { jwksMs: number; tokenMs: number };
  /** Waits until this login may write. Nothing is asked to the provider after it. */
  takeTurn?: () => Promise<void>;
}

/** What identifies the account at the provider. */
interface OidcIdentity {
  iss: string;
  sub: string;
}

/** A rejected login whose message is ours, so it can be logged. */
class OidcError extends Error {}

const recordSchema = z.record(z.string(), z.unknown());
const emailSchema = z.email();

/** Non-blank text of a claim. */
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** Local user from the claims of a single source: the email and its verification never come from two. */
function toUser(claims: Record<string, unknown>) {
  const email = emailSchema.safeParse(claims.email).data;
  if (!email) return { email: undefined, emailVerified: false, name: '' };
  return {
    email,
    emailVerified: claims.email_verified === true,
    name: text(claims.name) ?? text(claims.preferred_username) ?? email.slice(0, email.lastIndexOf('@')),
  };
}

/** `application/x-www-form-urlencoded`, as the Basic credentials of OAuth need (RFC 6749, 2.3.1). */
const formEncode = (value: string) => new URLSearchParams({ v: value }).toString().slice('v='.length);

/** Why a login was rejected, without any value of the response. The messages of jose only name claims. */
const reasonOf = (error: unknown) =>
  error instanceof OidcError || error instanceof errors.JOSEError ? error.message : describeFailure(error);

/**
 * Identity provider for Better Auth. Better Auth's own `genericOAuth` accepts a response without
 * `id_token`, does not compare its `sub` with userinfo's and waits for the discovery to start.
 */
export function createOidcProvider({
  config,
  discovery,
  fetch,
  log,
  timeouts = { jwksMs: JWKS_TIMEOUT_MS, tokenMs: TOKEN_TIMEOUT_MS },
  takeTurn,
}: OidcProviderDeps): OAuthProvider<OidcIdentity> {
  let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
  // The metadata does not change once read, so neither does the URL of the keys.
  function signingKeys(metadata: OidcMetadata) {
    jwks ??= createRemoteJWKSet(new URL(metadata.jwks_uri), {
      timeoutDuration: timeouts.jwksMs,
      [customFetch]: fetch,
    });
    return jwks;
  }

  async function requireMetadata(): Promise<OidcMetadata> {
    const metadata = await discovery.refresh();
    if (!metadata) throw new OidcError('the provider is not available');
    return metadata;
  }

  async function requestJson(what: string, url: string, init: RequestInit) {
    const response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(timeouts.tokenMs),
    });
    if (!response.ok) throw new OidcError(`unexpected status ${response.status} of the ${what}`);
    const parsed = recordSchema.safeParse(await response.json());
    if (!parsed.success) throw new OidcError(`unexpected response of the ${what}`);
    return parsed.data;
  }

  async function verifyIdToken(metadata: OidcMetadata, idToken: unknown, nonce: string | undefined) {
    if (typeof idToken !== 'string') throw new OidcError('the token response has no id_token');
    const announced = metadata.id_token_signing_alg_values_supported ?? ['RS256'];
    const { payload } = await jwtVerify(idToken, signingKeys(metadata), {
      issuer: metadata.issuer,
      audience: config.clientId,
      algorithms: ALLOWED_ALGORITHMS.filter((algorithm) => announced.includes(algorithm)),
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
      requiredClaims: ['sub', 'exp', 'iat'],
    });
    if (!nonce || payload.nonce !== nonce) throw new OidcError('unexpected "nonce" of the id_token');
    if (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== config.clientId) {
      throw new OidcError('unexpected "azp" of the id_token');
    }
    if (!text(payload.sub)) throw new OidcError('unexpected "sub" of the id_token');
    return payload;
  }

  /** Claims of the profile: the id_token's, or userinfo's when the id_token has no email. */
  async function readProfile(
    metadata: OidcMetadata,
    idClaims: JWTPayload,
    accessToken: unknown,
  ): Promise<Record<string, unknown>> {
    if (text(idClaims.email) || !metadata.userinfo_endpoint) return idClaims;
    if (typeof accessToken !== 'string') throw new OidcError('the token response has no access_token');
    const profile = await requestJson('userinfo endpoint', metadata.userinfo_endpoint, {
      headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    });
    if (profile.sub !== idClaims.sub) throw new OidcError('the "sub" of userinfo is not the id_token\'s');
    return profile;
  }

  return {
    id: OIDC_PROVIDER_ID,
    name: config.providerName,
    requiresIdTokenNonce: true,
    // `idToken` stays undefined: with it, Better Auth would accept logins with a token of the client.
    get issuer() {
      return discovery.current()?.issuer;
    },
    // With the issuer, so another provider with the same `sub` does not take over the account.
    accountSubject: ({ profile }) => `${profile.iss}|${profile.sub}`,

    createAuthorizationURL({ state, codeVerifier, redirectURI, idTokenNonce }) {
      const metadata = discovery.current();
      if (!metadata || !idTokenNonce) throw new Error('OIDC flow started without metadata or nonce');
      const url = new URL(metadata.authorization_endpoint);
      const params = {
        response_type: 'code',
        client_id: config.clientId,
        redirect_uri: redirectURI,
        scope: SCOPES,
        state,
        nonce: idTokenNonce,
        code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
        code_challenge_method: 'S256',
      };
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      return url;
    },

    async validateAuthorizationCode({ code, codeVerifier, redirectURI }) {
      try {
        const metadata = await requireMetadata();
        const body = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectURI,
          code_verifier: codeVerifier ?? '',
        });
        const headers: Record<string, string> = { accept: 'application/json' };
        const methods = metadata.token_endpoint_auth_methods_supported;
        if (!methods || methods.includes('client_secret_basic')) {
          const credentials = `${formEncode(config.clientId)}:${formEncode(config.clientSecret)}`;
          headers.authorization = `Basic ${Buffer.from(credentials).toString('base64')}`;
        } else {
          body.set('client_id', config.clientId);
          body.set('client_secret', config.clientSecret);
        }
        // Only `raw`: without `accessToken`, `idToken` or `refreshToken`, Better Auth stores none.
        return {
          raw: await requestJson('token endpoint', metadata.token_endpoint, {
            method: 'POST',
            headers,
            body,
          }),
        };
      } catch (error) {
        // Better Auth logs what is thrown: never the original error. It answers `null` with an error.
        log.warn({ reason: reasonOf(error) }, 'OIDC code exchange failed');
        return null;
      }
    },

    async getUserInfo({ raw, expectedIdTokenNonce }) {
      try {
        const metadata = await requireMetadata();
        const idClaims = await verifyIdToken(metadata, raw?.id_token, expectedIdTokenNonce);
        const user = toUser(await readProfile(metadata, idClaims, raw?.access_token));
        await takeTurn?.();
        return { user, data: { iss: metadata.issuer, sub: String(idClaims.sub) } };
      } catch (error) {
        log.warn({ reason: reasonOf(error) }, 'OIDC login rejected');
        return null;
      }
    },
  };
}
