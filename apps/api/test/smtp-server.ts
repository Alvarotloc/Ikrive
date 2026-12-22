import { onTestFinished } from 'vitest';
import { type SmtpServerOptions, startFakeSmtp } from './fake-smtp';

export type { ReceivedMail } from './fake-smtp';

/** `startFakeSmtp`, closed when the test finishes. */
export async function startSmtpServer(options?: SmtpServerOptions) {
  const server = await startFakeSmtp(options);
  onTestFinished(server.close);
  return server;
}
