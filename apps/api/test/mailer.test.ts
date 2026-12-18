import { describe, expect, it, vi } from 'vitest';
import type { SmtpConfig } from '../src/config';
import { createMailer, MAIL_TIMEOUT_MS, transportOptions } from '../src/lib/mailer';
import { startSmtpServer } from './smtp-server';

const AUTH = { user: 'smtp-login', pass: 'smtp-secret' };
const message = { to: 'ada@example.net', subject: 'Cambio de aceite', text: 'Mi coche' };

const configFor = (port: number, overrides: Partial<SmtpConfig> = {}): SmtpConfig => ({
  host: '127.0.0.1',
  port,
  security: 'none',
  auth: null,
  from: { name: 'Garaje de Ána', address: 'ikrive@example.com' },
  ...overrides,
});

/** Message of the error the send fails with. */
const failure = (sending: Promise<void>) =>
  sending.then(
    () => 'sent',
    (error: unknown) => {
      expect(error).toBeInstanceOf(Error);
      // The original error, with the text of the server, must not travel with it.
      expect((error as Error).cause).toBeUndefined();
      return (error as Error).message;
    },
  );

describe('createMailer', () => {
  it('is off without configuration', () => {
    expect(createMailer(null)).toBeNull();
  });

  it('sends a plain text mail', async () => {
    const server = await startSmtpServer();
    const text = 'Revisión del león: 1.234 €\n.empieza por punto\n\nhttps://ikrive.example.com/vehicles/v1';
    const subject = 'Mantenimiento próximo: Revisión de la dirección y alineación del León de Íñigo';

    await createMailer(configFor(server.port, { auth: AUTH })).send({ ...message, subject, text });

    expect(server.mails).toHaveLength(1);
    const [mail] = server.mails;
    expect(mail).toMatchObject({ from: 'ikrive@example.com', to: ['ada@example.net'], text });
    expect(mail?.headers).toMatchObject({
      subject,
      from: 'Garaje de Ána <ikrive@example.com>',
      to: 'ada@example.net',
      'auto-submitted': 'auto-generated',
    });
    expect(mail?.headers['content-type']).toMatch(/^text\/plain; charset=utf-8/);
    expect(server.credentials).toEqual([AUTH]);
    await vi.waitFor(() => expect(server.openConnections()).toBe(0));
  });

  it('sends without credentials when there are none', async () => {
    const server = await startSmtpServer();
    await createMailer(configFor(server.port)).send(message);
    expect(server.mails).toHaveLength(1);
    expect(server.credentials).toEqual([]);
  });

  it('reports SMTP errors without the server text', async () => {
    const rejected = await startSmtpServer({
      replies: { auth: '535 5.7.8 Authentication failed for smtp-login at mail.internal' },
    });
    expect(await failure(createMailer(configFor(rejected.port, { auth: AUTH })).send(message))).toBe(
      'SMTP 535 5.7.8',
    );
    expect(rejected.commands.some((command) => command.startsWith('MAIL'))).toBe(false);

    // Without an enhanced code, only the reply code.
    const unknown = await startSmtpServer({ replies: { rcpt: '550 No such user ada@example.net' } });
    expect(await failure(createMailer(configFor(unknown.port)).send(message))).toBe('SMTP 550');
    expect(unknown.mails).toEqual([]);

    await unknown.close();
    expect(await failure(createMailer(configFor(unknown.port)).send(message))).toBe(
      'SMTP connection failed: ECONNREFUSED',
    );
  });

  it('gives up after the timeout and closes the connection', async () => {
    expect(MAIL_TIMEOUT_MS).toBe(10_000);
    const server = await startSmtpServer({ silent: true });

    const sending = failure(createMailer(configFor(server.port), { timeoutMs: 100 }).send(message));
    expect(await sending).toBe('Timeout after 100 ms');

    expect(server.connections()).toBe(1);
    await vi.waitFor(() => expect(server.openConnections()).toBe(0));
  });

  it('sends nothing without STARTTLS', async () => {
    const server = await startSmtpServer();
    const mailer = createMailer(configFor(server.port, { security: 'starttls', auth: AUTH }));

    expect(await failure(mailer.send(message))).toBe('SMTP STARTTLS failed');

    expect(server.commands.map((command) => command.split(' ')[0])).toEqual(['EHLO', 'STARTTLS']);
    expect(server.mails).toEqual([]);
  });

  it('keeps line breaks in the subject out of the headers', async () => {
    const server = await startSmtpServer();
    const subject = 'Aceite\r\nBcc: eve@example.org\nCc: mallory@example.org\r\n\r\nCuerpo falso';

    await createMailer(configFor(server.port)).send({ ...message, subject });

    expect(server.commands.filter((command) => command.startsWith('RCPT'))).toEqual([
      'RCPT TO:<ada@example.net>',
    ]);
    const [mail] = server.mails;
    expect(mail?.headers).not.toHaveProperty('bcc');
    expect(mail?.headers).not.toHaveProperty('cc');
    expect(mail?.headers.subject).toContain('Aceite');
    expect(mail?.text).toBe('Mi coche');
  });
});

describe('transportOptions', () => {
  it('maps each security mode to the transport options', () => {
    const base = { host: '127.0.0.1', port: 25, disableFileAccess: true, disableUrlAccess: true };
    expect(transportOptions(configFor(25, { security: 'tls', auth: AUTH }))).toEqual({
      ...base,
      secure: true,
      auth: AUTH,
    });
    expect(transportOptions(configFor(25, { security: 'starttls' }))).toEqual({
      ...base,
      secure: false,
      requireTLS: true,
    });
    expect(transportOptions(configFor(25, { security: 'none' }))).toEqual({
      ...base,
      secure: false,
      ignoreTLS: true,
    });
  });
});
