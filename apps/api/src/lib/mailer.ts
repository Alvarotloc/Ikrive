import { createTransport } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { SmtpConfig } from '../config';

/** A server that has not accepted the whole message in this time is given up (no retries). */
export const MAIL_TIMEOUT_MS = 10_000;

export interface MailMessage {
  /** A single address, without name. */
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /**
   * Resolves when the server accepts the message; rejects with a short, storable error otherwise:
   * only codes, never the text of the server, which may include the user, the host or an address.
   */
  send(message: MailMessage): Promise<void>;
}

/** Options of nodemailer for each security mode. `starttls` is mandatory, never opportunistic. */
export function transportOptions({ host, port, security, auth }: SmtpConfig): SMTPTransport.Options {
  return {
    host,
    port,
    secure: security === 'tls',
    ...(security === 'starttls' && { requireTLS: true }),
    ...(security === 'none' && { ignoreTLS: true }),
    ...(auth && { auth }),
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

/** Fields that nodemailer adds to its errors. */
interface SmtpError extends Error {
  code?: string;
  responseCode?: number;
  response?: string;
}

/** Code of a system error, which nodemailer replaces with its own: `connect ECONNREFUSED …`. */
const SYSTEM_ERROR = /^[a-z]+ (E[A-Z_]+)\b/i;
/** Enhanced status code (RFC 3463) after the reply code: `535 5.7.8 …`. */
const ENHANCED_CODE = /^\d{3}[ -](\d\.\d{1,3}\.\d{1,3})\b/;

function describe(error: SmtpError, timeoutMs: number): string {
  const { code, responseCode, response } = error;
  if (code === 'EABORT' || code === 'ETIMEDOUT') return `Timeout after ${timeoutMs} ms`;
  if (code === 'ETLS') return 'SMTP STARTTLS failed';
  if (responseCode) {
    const enhanced = ENHANCED_CODE.exec(response ?? '')?.[1];
    return enhanced ? `SMTP ${responseCode} ${enhanced}` : `SMTP ${responseCode}`;
  }
  return `SMTP connection failed: ${SYSTEM_ERROR.exec(error.message)?.[1] ?? code ?? 'UNKNOWN'}`;
}

/** Mail over SMTP, `null` when it is not configured. One connection per message: none stays open. */
export function createMailer(config: SmtpConfig, options?: { timeoutMs?: number }): Mailer;
export function createMailer(config: SmtpConfig | null, options?: { timeoutMs?: number }): Mailer | null;
export function createMailer(
  config: SmtpConfig | null,
  { timeoutMs = MAIL_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Mailer | null {
  if (!config) return null;
  const transport = createTransport(transportOptions(config));
  return {
    async send({ to, subject, text }) {
      try {
        await transport.sendMail({
          from: config.from,
          to: { name: '', address: to },
          subject,
          text,
          headers: { 'Auto-Submitted': 'auto-generated' },
          // For the whole exchange, and it closes the socket; nodemailer's own timeouts are per phase.
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        // Without `cause`: the original carries the text of the server.
        throw new Error(describe(error as SmtpError, timeoutMs));
      }
    },
  };
}
