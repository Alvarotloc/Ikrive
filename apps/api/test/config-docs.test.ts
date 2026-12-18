import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { ENV_VARIABLES, loadConfig } from '../src/config';
import { MAIL_TIMEOUT_MS } from '../src/lib/mailer';
import { SMTP_NOT_CONFIGURED } from '../src/modules/notification-channels/email';

const GUIDE = join(import.meta.dirname, '../../../docs/self-hosting.md');

/** Variables read outside the config schema: the process time zone and the version baked into the image. */
const EXTRA_VARIABLES = ['TZ', 'IKRIVE_VERSION'];

describe('docs/self-hosting.md', () => {
  it('documents every environment variable', () => {
    const tableRows = readFileSync(GUIDE, 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('|'));
    const documented = (key: string) => tableRows.some((row) => row.startsWith(`| \`${key}\` |`));

    expect(ENV_VARIABLES).toContain('AUTH_SECRET');
    const missing = [...ENV_VARIABLES, ...EXTRA_VARIABLES].filter((key) => !documented(key));
    expect(missing).toEqual([]);
  });

  it('documents the OIDC setup', () => {
    const guide = readFileSync(GUIDE, 'utf8');
    const start = guide.indexOf('\n## Inicio de sesión con OIDC (SSO)\n');
    expect(start).toBeGreaterThan(-1);
    const end = guide.indexOf('\n## ', start + 1);
    const section = guide.slice(start, end === -1 ? undefined : end);

    expect(section).toContain('/api/auth/callback/oidc');
    // A complete example with the four variables, for a named provider.
    const example = section.match(/```dotenv\n([\s\S]*?)```/)?.[1] ?? '';
    for (const key of ['OIDC_ISSUER_URL', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET', 'OIDC_PROVIDER_NAME']) {
      expect(example).toMatch(new RegExp(`^${key}=\\S`, 'm'));
    }
    expect(section).toContain('Authentik');
    expect(example).toContain('OIDC_PROVIDER_NAME=Authentik');
    // Recycled emails and the access log of a reverse proxy.
    expect(section).toMatch(/emails reciclados/i);
    expect(section).toMatch(/herede esa dirección podría vincularse/);
    expect(section).toMatch(/log de accesos de un proxy inverso/);
  });

  it('documents the SMTP setup', () => {
    const guide = readFileSync(GUIDE, 'utf8');
    const start = guide.indexOf('\n## Correo (SMTP)\n');
    expect(start).toBeGreaterThan(-1);
    const section = guide.slice(start, guide.indexOf('\n## ', start + 1));

    // A complete example, valid as it is, with every variable.
    const example = section.match(/```dotenv\n([\s\S]*?)```/)?.[1] ?? '';
    const env = parseEnv(example);
    const variables = ENV_VARIABLES.filter((key) => key.startsWith('SMTP_'));
    expect(variables).toHaveLength(6);
    expect(Object.keys(env).sort()).toEqual([...variables].sort());
    expect(loadConfig({ NODE_ENV: 'test', ...env }).SMTP).toMatchObject({
      port: 587,
      security: 'starttls',
      auth: { pass: expect.stringContaining('$') },
      from: { name: 'Ikrive', address: 'ikrive@example.com' },
    });
    expect(section).toContain('NODE_EXTRA_CA_CERTS=');
    expect(section).toMatch(/comillas simples/);

    // Every error that a channel can store has its row.
    const rows = section.split('\n').filter((line) => line.startsWith('| `'));
    for (const error of [
      SMTP_NOT_CONFIGURED,
      `Timeout after ${MAIL_TIMEOUT_MS} ms`,
      'SMTP STARTTLS failed',
      'SMTP 535 5.7.8',
      'SMTP 550 5.7.1',
      'SMTP connection failed: ECONNREFUSED',
      'SMTP connection failed: ENOTFOUND',
      'SMTP connection failed: ESOCKET',
    ]) {
      expect(
        rows.some((line) => line.startsWith(`| \`${error}\``)),
        error,
      ).toBe(true);
    }
    expect(guide).toMatch(/rechaza con `400` un zip que tenga alguno/);
  });

  it('documents the automatic backups', () => {
    const guide = readFileSync(GUIDE, 'utf8');
    const section = (heading: string) => {
      const start = guide.indexOf(`\n${heading}\n`);
      expect(start, heading).toBeGreaterThan(-1);
      const end = guide.indexOf('\n## ', start + 1);
      return guide.slice(start, end === -1 ? undefined : end);
    };

    const backups = section('## Copias de seguridad');
    expect(backups).toContain('### Copias automáticas');
    expect(backups).toContain('/data/backups');
    expect(backups).toContain('BACKUP_CRON=');
    expect(backups).toContain('### Restaurar una copia automática');
    expect(backups).toMatch(/^unzip .*ikrive-backup-.*\.zip -d data$/m);
    expect(backups).toContain('chown -R 1000:1000 data');

    const jobs = section('## Lanzar los jobs a mano');
    expect(jobs).toContain('node dist/job.js backup');
    expect(jobs).toContain('"job":"backup"');
    // The lock only covers the server process: a CLI backup during a scheduled one is not protected.
    expect(jobs).toMatch(/`backup` responde `409` si el servidor ya está haciendo una copia/);
    expect(jobs).toMatch(
      /No lances `node dist\/job\.js backup` mientras el servidor esté haciendo una copia/,
    );
  });
});

describe('docs/api.md', () => {
  const doc = (name: string) => readFileSync(join(import.meta.dirname, '../../..', name), 'utf8');

  it('documents the API and Home Assistant', () => {
    const guide = doc('docs/api.md');

    expect(guide).toContain('/api/docs');
    expect(guide).toContain('Authorization: Bearer');
    expect(guide).toContain('rest_command');
    expect(guide).toContain('/odometer');
    expect(guide).toContain('Tokens de API');
    for (const readme of ['README.md', 'README.es.md']) expect(doc(readme), readme).toContain('docs/api.md');
  });
});
