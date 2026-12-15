import {
  type ApiToken,
  type ApiTokenSecret,
  type CreateApiToken,
  createApiTokenSchema,
} from '@ikrive/shared';
import type { SessionUser } from '../../auth';
import { NotFoundError } from '../../lib/errors';
import {
  API_TOKEN_PREFIX,
  generateFeedToken,
  hashVerifier,
  parseFeedToken,
  verifierMatches,
} from '../../lib/tokens';
import type { ApiTokenRow, ApiTokensRepository } from './repository';

const DAY_MS = 86_400_000;

const toApiToken = (row: ApiTokenRow): ApiToken => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  expiresAt: row.expiresAt?.toISOString() ?? null,
});

export function createApiTokensService(repo: ApiTokensRepository) {
  return {
    /** New personal token; its value is only returned here. */
    create(userId: string, input: CreateApiToken, now = new Date()): ApiTokenSecret {
      const { name, expiresInDays } = createApiTokenSchema.parse(input);
      const { token, selector, verifier } = generateFeedToken();
      const row = repo.create({
        userId,
        name,
        selector,
        verifierHash: hashVerifier(verifier),
        expiresAt: expiresInDays === undefined ? null : new Date(now.getTime() + expiresInDays * DAY_MS),
        createdAt: now,
      });
      return { ...toApiToken(row), token: API_TOKEN_PREFIX + token };
    },

    list(userId: string): ApiToken[] {
      return repo.listByUser(userId).map(toApiToken);
    },

    /** Revokes (deletes) an own token; someone else's is a 404, like an unknown one. */
    remove(userId: string, id: string) {
      if (repo.delete(userId, id) === 0) throw new NotFoundError('API token not found');
    },

    /**
     * The owner of a token (`ikv_` + selector + verifier) and the token's id, recording its use; null
     * when it is malformed, unknown (or revoked), expired, or its owner is disabled, so a caller cannot
     * tell which part was wrong.
     */
    authenticate(raw: string, now = new Date()): { user: SessionUser; tokenId: string } | null {
      const parsed = raw.startsWith(API_TOKEN_PREFIX)
        ? parseFeedToken(raw.slice(API_TOKEN_PREFIX.length))
        : null;
      const row = parsed && repo.findBySelector(parsed.selector);
      if (
        !parsed ||
        !row ||
        !verifierMatches(parsed.verifier, row.token.verifierHash) ||
        (row.token.expiresAt !== null && now >= row.token.expiresAt)
      ) {
        return null;
      }
      repo.touch(row.token.id, now);
      return { user: row.user, tokenId: row.token.id };
    },
  };
}

export type ApiTokensService = ReturnType<typeof createApiTokensService>;
