import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const load = (env: Record<string, string> = {}) => loadConfig({ NODE_ENV: 'test', ...env });

describe('TRUSTED_ORIGINS', () => {
  it('parses TRUSTED_ORIGINS with the Capacitor defaults', () => {
    expect(load().TRUSTED_ORIGINS).toEqual(['capacitor://localhost', 'https://localhost']);
  });

  it('trims and drops empty TRUSTED_ORIGINS items', () => {
    const config = load({ TRUSTED_ORIGINS: ' myapp://ikrive , ,https://app.example.com:8443,' });
    expect(config.TRUSTED_ORIGINS).toEqual(['myapp://ikrive', 'https://app.example.com:8443']);
  });

  it('allows an empty TRUSTED_ORIGINS list', () => {
    expect(load({ TRUSTED_ORIGINS: '' }).TRUSTED_ORIGINS).toEqual([]);
    expect(load({ TRUSTED_ORIGINS: ' , ' }).TRUSTED_ORIGINS).toEqual([]);
  });

  it('rejects TRUSTED_ORIGINS entries that are not origins', () => {
    const invalid = [
      'https://app.example.com/path',
      'https://app.example.com?x=1',
      'https://app.example.com#top',
      '*',
      'https://*.example.com',
      'localhost:3000',
    ];
    for (const entry of invalid) {
      expect(() => load({ TRUSTED_ORIGINS: `capacitor://localhost,${entry}` }), entry).toThrow(
        /Invalid configuration[\s\S]*TRUSTED_ORIGINS/,
      );
    }
  });
});

describe('OIDC', () => {
  const ISSUER = 'https://id.example.com/app';
  const SECRET = 'a-very-private-client-secret';
  const complete: Record<string, string> = {
    OIDC_ISSUER_URL: ISSUER,
    OIDC_CLIENT_ID: 'ikrive-client',
    OIDC_CLIENT_SECRET: SECRET,
  };
  const required = Object.keys(complete);

  /** Message of the configuration error, `''` when the configuration is valid. */
  function failure(env: Record<string, string>): string {
    try {
      load(env);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  it('leaves OIDC off without variables', () => {
    expect(load().OIDC).toBeNull();
  });

  it('reads a complete OIDC configuration', () => {
    const base = { issuerUrl: ISSUER, clientId: 'ikrive-client', clientSecret: SECRET };
    expect(load(complete).OIDC).toEqual({ ...base, providerName: 'SSO' });
    expect(load({ ...complete, OIDC_PROVIDER_NAME: ' Authentik ' }).OIDC).toEqual({
      ...base,
      providerName: 'Authentik',
    });
  });

  it('rejects an incomplete OIDC configuration naming the missing variables', () => {
    // Every proper subset of the required variables (as a bitmask), with and without the name.
    for (let mask = 0; mask < 7; mask++) {
      const present = required.filter((_, index) => mask & (1 << index));
      const missing = required.filter((key) => !present.includes(key));
      for (const name of [undefined, 'Provider Name']) {
        if (mask === 0 && !name) continue;
        const env = Object.fromEntries(present.map((key) => [key, complete[key] ?? '']));
        const message = failure(name ? { ...env, OIDC_PROVIDER_NAME: name } : env);
        expect(message).toMatch(/^Invalid configuration/);
        for (const key of missing) expect(message).toContain(key);
        for (const key of present) expect(message).not.toContain(key);
        for (const value of [...Object.values(complete), 'Provider Name']) {
          expect(message).not.toContain(value);
        }
      }
    }
  });

  it('treats blank OIDC variables as undefined', () => {
    const keys = [...required, 'OIDC_PROVIDER_NAME'];
    for (const blank of ['', '   ', '\t']) {
      expect(load(Object.fromEntries(keys.map((key) => [key, blank]))).OIDC).toBeNull();
      expect(failure({ ...complete, OIDC_CLIENT_SECRET: blank })).toContain('OIDC_CLIENT_SECRET');
      expect(load({ ...complete, OIDC_PROVIDER_NAME: blank }).OIDC?.providerName).toBe('SSO');
    }
  });

  it('rejects an invalid OIDC issuer URL', () => {
    for (const url of [
      'id.example.com',
      'ftp://id.example.com',
      'https://user:hunter2@id.example.com',
      'https://user@id.example.com',
      'https://id.example.com/?tenant=1',
      'https://id.example.com/?',
      'https://id.example.com/#top',
    ]) {
      const message = failure({ ...complete, OIDC_ISSUER_URL: url });
      expect(message, url).toMatch(/^Invalid configuration[\s\S]*OIDC_ISSUER_URL/);
      expect(message).not.toContain(url);
    }
    expect(load({ ...complete, OIDC_ISSUER_URL: 'http://192.168.1.10:9000/app/' }).OIDC?.issuerUrl).toBe(
      'http://192.168.1.10:9000/app/',
    );
    const both = failure({ OIDC_ISSUER_URL: 'nope', OIDC_CLIENT_ID: 'x' });
    expect(both).toContain('OIDC_ISSUER_URL');
    expect(both).toContain('OIDC_CLIENT_SECRET');
  });
});

describe('backups', () => {
  it('accepts a valid BACKUP_CRON and treats a blank one as unset', () => {
    expect(load().BACKUP_CRON).toBeUndefined();
    expect(load({ BACKUP_CRON: '   ' }).BACKUP_CRON).toBeUndefined();
    expect(load({ BACKUP_CRON: ' 0 3 * * * ' }).BACKUP_CRON).toBe('0 3 * * *');
    expect(load({ BACKUP_CRON: '0 30 3 * * *' }).BACKUP_CRON).toBe('0 30 3 * * *');
  });

  it('rejects an invalid BACKUP_CRON naming the variable', () => {
    for (const value of ['nope', '61 3 * * *', '0 3 * *']) {
      expect(() => load({ BACKUP_CRON: value }), value).toThrow(/Invalid configuration[\s\S]*BACKUP_CRON/);
    }
  });

  it('defaults BACKUP_RETENTION to 7 and rejects values below 1 or not integers', () => {
    expect(load().BACKUP_RETENTION).toBe(7);
    expect(load({ BACKUP_RETENTION: '1' }).BACKUP_RETENTION).toBe(1);
    expect(load({ BACKUP_RETENTION: '30' }).BACKUP_RETENTION).toBe(30);
    for (const value of ['0', '-1', '2.5', 'many']) {
      expect(() => load({ BACKUP_RETENTION: value }), value).toThrow(
        /Invalid configuration[\s\S]*BACKUP_RETENTION/,
      );
    }
  });
});
