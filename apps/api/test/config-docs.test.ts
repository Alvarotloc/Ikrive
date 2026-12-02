import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENV_VARIABLES } from '../src/config';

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
});
