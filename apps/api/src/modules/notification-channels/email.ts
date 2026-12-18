import type { Mailer } from '../../lib/mailer';
import type { NotificationChannel } from './channels';

/** Error of a stored email channel on a server whose SMTP configuration was removed. */
export const SMTP_NOT_CONFIGURED = 'SMTP is not configured on this server';

/** Sends each message as a plain text mail to `to`, the address of the account. */
export function createEmailChannel({
  mailer,
  to,
}: {
  mailer: Mailer | null;
  to: string;
}): NotificationChannel {
  return {
    async send({ title, body, link }) {
      if (!mailer) throw new Error(SMTP_NOT_CONFIGURED);
      await mailer.send({ to, subject: title, text: link ? `${body}\n\n${link}` : body });
    },
  };
}
