import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { user } from './auth';

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/**
 * Personal API token of a user, for scripts and integrations. The token is never stored: only its
 * selector (lookup) and the SHA-256 of its verifier (compared in constant time), as in
 * `calendar_feeds`. Revoking deletes the row.
 */
export const apiTokens = sqliteTable(
  'api_tokens',
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    selector: text().notNull(),
    /** Hex SHA-256 of the verifier. */
    verifierHash: text().notNull(),
    /** `null`: never expires. */
    expiresAt: integer({ mode: 'timestamp_ms' }),
    lastUsedAt: integer({ mode: 'timestamp_ms' }),
    createdAt: integer({ mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('api_tokens_selector_idx').on(t.selector),
    index('api_tokens_user_id_idx').on(t.userId),
  ],
);
