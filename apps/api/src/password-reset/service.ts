import { createHash } from 'node:crypto';
import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { and, count, eq, gt } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db/client';
import { account, user as users, verification } from '../db/schema';
import type { Mailer } from '../lib/mailer';
import { createSettingsRepository } from '../modules/settings/repository';
import { describeFailure } from '../oidc/discovery';
import { resetMessage } from './messages';

/** How long a link is valid. The text of the mail says it too. */
export const RESET_TOKEN_SECONDS = 3600;
/** Links of an account that can be valid at once: nobody can fill a mailbox by asking for more. */
export const MAX_LIVE_LINKS = 3;
/** Better Auth's prefix of the identifier of a reset token in `verification`. */
export const RESET_IDENTIFIER_PREFIX = 'reset-password:';

export interface PasswordReset {
  /** Decides whether to mail the link and starts sending it, without waiting. Never throws. */
  send(user: { id: string; email: string }, token: string): void;
  /** Drops the pending links of the account. */
  revoke(userId: string): void;
}

/** The identifier as Better Auth stores it (`storeIdentifier: 'hashed'`). */
const storedIdentifier = (token: string) =>
  createHash('sha256').update(`${RESET_IDENTIFIER_PREFIX}${token}`).digest('base64url');

/**
 * What Better Auth leaves out of the reset of the password: which accounts get the mail, how many links
 * they can have and the mail itself. `null` without SMTP.
 */
export function createPasswordReset({
  db,
  mailer,
  baseUrl,
  log,
}: {
  db: Db;
  mailer: Mailer | null;
  baseUrl: string;
  log: Pick<FastifyBaseLogger, 'error'>;
}): PasswordReset | null {
  if (!mailer) return null;
  const settings = createSettingsRepository(db);

  const dropLink = (token: string) =>
    db
      .delete(verification)
      .where(eq(verification.identifier, storedIdentifier(token)))
      .run();

  /** Only an active account with a password, and with the new link within the limit. */
  const canReceive = (userId: string) => {
    const owner = db
      .select({ disabledAt: users.disabledAt, credentialId: account.id })
      .from(users)
      .innerJoin(account, and(eq(account.userId, users.id), eq(account.providerId, 'credential')))
      .where(eq(users.id, userId))
      .get();
    if (!owner || owner.disabledAt) return false;
    const live = db
      .select({ value: count() })
      .from(verification)
      .where(and(eq(verification.value, userId), gt(verification.expiresAt, new Date())))
      .get();
    return (live?.value ?? 0) <= MAX_LIVE_LINKS;
  };

  /** The link is not known to have arrived: it stops working and leaves room for another one. */
  const fail = (token: string, reason: string) => {
    log.error({ reason }, 'Password reset email could not be sent');
    try {
      dropLink(token);
    } catch (error) {
      log.error({ reason: describeFailure(error) }, 'A password reset link could not be deleted');
    }
  };

  return {
    // Synchronous until the mail leaves: no other request gets in between the count and the delete.
    send({ id, email }, token) {
      try {
        // Every live row is then a link that was mailed: the discarded ones do not count for the limit.
        if (!canReceive(id)) {
          dropLink(token);
          return;
        }
        const locale = settings.findByUserId(id)?.locale ?? DEFAULT_USER_SETTINGS.locale;
        const link = `${baseUrl.replace(/\/+$/, '')}/reset-password#token=${token}`;
        // The errors of the mailer only have codes, never the address.
        mailer
          .send({ to: email, ...resetMessage(locale, link) })
          .catch((error: unknown) => fail(token, error instanceof Error ? error.message : 'unknown error'));
      } catch (error) {
        // Of the database: its message can have the values of the query.
        fail(token, describeFailure(error));
      }
    },
    revoke(userId) {
      db.delete(verification).where(eq(verification.value, userId)).run();
    },
  };
}
