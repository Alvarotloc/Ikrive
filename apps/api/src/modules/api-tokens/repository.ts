import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { activeUserFilter } from '../../db/filters';
import { apiTokens, user } from '../../db/schema';

export type ApiTokenRow = typeof apiTokens.$inferSelect;
export type NewApiTokenRow = typeof apiTokens.$inferInsert;

export function createApiTokensRepository(db: Db) {
  return {
    /** Newest first; tokens created in the same millisecond keep their insertion order (reversed). */
    listByUser(userId: string) {
      return db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.userId, userId))
        .orderBy(desc(apiTokens.createdAt), desc(sql`rowid`))
        .all();
    },
    create(values: NewApiTokenRow) {
      return db.insert(apiTokens).values(values).returning().get();
    },
    /** Number of rows deleted: 0 when the token does not exist or belongs to another user. */
    delete(userId: string, id: string) {
      return db
        .delete(apiTokens)
        .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)))
        .run().changes;
    },
    /** The token of a selector and its owner, unless the owner is disabled (then it does not exist). */
    findBySelector(selector: string) {
      return db
        .select({
          token: apiTokens,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            emailVerified: user.emailVerified,
            image: user.image,
            role: user.role,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
          },
        })
        .from(apiTokens)
        .innerJoin(user, eq(user.id, apiTokens.userId))
        .where(and(eq(apiTokens.selector, selector), activeUserFilter))
        .get();
    },
    touch(id: string, lastUsedAt: Date) {
      db.update(apiTokens).set({ lastUsedAt }).where(eq(apiTokens.id, id)).run();
    },
  };
}

export type ApiTokensRepository = ReturnType<typeof createApiTokensRepository>;
