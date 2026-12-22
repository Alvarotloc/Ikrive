import { createServer, type Socket } from 'node:net';

/** A message accepted by the fake server, already decoded. */
export interface ReceivedMail {
  /** Envelope: what decides who gets it. */
  from: string;
  to: string[];
  /** Unfolded and decoded headers, by lowercase name. */
  headers: Record<string, string>;
  text: string;
}

export interface SmtpServerOptions {
  /** Replies instead of the usual ones, e.g. `535 5.7.8 Bad credentials`. STARTTLS is never supported. */
  replies?: { auth?: string; rcpt?: string; starttls?: string };
  /** Accepts the connection and never says anything. */
  silent?: boolean;
  /** Any free one by default. */
  port?: number;
}

/** Bytes of a quoted-printable text; `_` is a space only in the encoded words of a header. */
const quotedPrintable = (text: string) =>
  Buffer.from(
    text
      .replace(/=\r\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))),
    'latin1',
  );

const decodeHeader = (value: string) =>
  value
    // The space between two encoded words is not part of the text.
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?utf-8\?([QB])\?(.*?)\?=/gi, (_, encoding: string, text: string) =>
      (encoding.toUpperCase() === 'B'
        ? Buffer.from(text, 'base64')
        : quotedPrintable(text.replaceAll('_', ' '))
      ).toString('utf8'),
    );

function parseMail(raw: string): Pick<ReceivedMail, 'headers' | 'text'> {
  const end = raw.indexOf('\r\n\r\n');
  const headers: Record<string, string> = {};
  for (const line of raw
    .slice(0, end)
    .replace(/\r\n[ \t]+/g, ' ')
    .split('\r\n')) {
    const colon = line.indexOf(':');
    headers[line.slice(0, colon).toLowerCase()] = decodeHeader(line.slice(colon + 1).trim());
  }
  const body = raw.slice(end + 4);
  const encoding = headers['content-transfer-encoding']?.toLowerCase();
  const bytes =
    encoding === 'base64'
      ? Buffer.from(body, 'base64')
      : encoding === 'quoted-printable'
        ? quotedPrintable(body)
        : Buffer.from(body, 'latin1');
  return { headers, text: bytes.toString('utf8').replaceAll('\r\n', '\n').trimEnd() };
}

/**
 * Fake SMTP server on 127.0.0.1, without encryption, so point to it with `SMTP_SECURITY=none`: `env` has
 * the variables. It records the commands and the messages. Without Vitest: the E2E tests use it too, and
 * whoever starts it closes it. The API tests use `startSmtpServer` (`smtp-server.ts`).
 */
export async function startFakeSmtp({ replies = {}, silent = false, port = 0 }: SmtpServerOptions = {}) {
  const commands: string[] = [];
  const mails: ReceivedMail[] = [];
  const credentials: { user: string; pass: string }[] = [];
  const sockets = new Set<Socket>();
  let connections = 0;

  const server = createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let buffer = '';
    let data = false;
    let envelope = { from: '', to: [] as string[] };

    const onCommand = (line: string) => {
      commands.push(line);
      const verb = line.split(' ', 1)[0]?.toUpperCase();
      const address = /<(.*?)>/.exec(line)?.[1] ?? '';
      switch (verb) {
        case 'EHLO':
          return reply('250-fake.test\r\n250-8BITMIME\r\n250 AUTH PLAIN');
        case 'AUTH': {
          const [, user = '', pass = ''] = Buffer.from(line.split(' ')[2] ?? '', 'base64')
            .toString('utf8')
            .split('\0');
          credentials.push({ user, pass });
          return reply(replies.auth ?? '235 2.7.0 Accepted');
        }
        case 'MAIL':
          envelope = { from: address, to: [] };
          return reply('250 2.1.0 OK');
        case 'RCPT':
          if (!replies.rcpt) envelope.to.push(address);
          return reply(replies.rcpt ?? '250 2.1.5 OK');
        case 'DATA':
          data = true;
          return reply('354 Go ahead');
        case 'QUIT':
          reply('221 2.0.0 Bye');
          return socket.end();
        case 'STARTTLS':
          return reply(replies.starttls ?? '502 5.5.1 Command not implemented');
        default:
          return reply('502 5.5.1 Command not implemented');
      }
    };

    socket.setEncoding('latin1');
    if (!silent) reply('220 fake.test ESMTP');
    socket.on('data', (chunk) => {
      if (silent) return;
      buffer += chunk;
      while (true) {
        const terminator = data ? '\r\n.\r\n' : '\r\n';
        const end = buffer.indexOf(terminator);
        if (end === -1) return;
        const content = buffer.slice(0, end);
        buffer = buffer.slice(end + terminator.length);
        if (data) {
          data = false;
          mails.push({ ...envelope, ...parseMail(content.replace(/^\.\./gm, '.')) });
          reply('250 2.0.0 Queued');
        } else {
          onCommand(content);
        }
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The fake SMTP server has no port');

  const close = () =>
    new Promise<void>((resolve) => {
      for (const socket of sockets) socket.destroy();
      server.close(() => resolve());
    });

  return {
    port: address.port,
    commands,
    mails,
    credentials,
    /** Connections received, and how many are still open. */
    connections: () => connections,
    openConnections: () => sockets.size,
    /** Stops it: from then on, connections are refused. */
    close,
    env: {
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(address.port),
      SMTP_SECURITY: 'none',
      SMTP_FROM: 'Ikrive <ikrive@example.com>',
    },
  };
}
