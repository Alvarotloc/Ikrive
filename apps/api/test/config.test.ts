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

describe('SMTP', () => {
  const PASSWORD = 'a-very-private-smtp-password';
  const minimal: Record<string, string> = {
    SMTP_HOST: 'smtp.example.com',
    SMTP_FROM: 'ikrive@example.com',
  };
  const complete: Record<string, string> = {
    ...minimal,
    SMTP_PORT: '2525',
    SMTP_SECURITY: 'none',
    SMTP_USER: 'smtp-login',
    SMTP_PASSWORD: PASSWORD,
  };

  /** Message of the configuration error, `''` when the configuration is valid. */
  function failure(env: Record<string, string>): string {
    try {
      load(env);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  const without = (key: string) => Object.fromEntries(Object.entries(complete).filter(([k]) => k !== key));

  it('leaves SMTP off without variables', () => {
    expect(load().SMTP).toBeNull();
    for (const blank of ['', '   ', '\t']) {
      expect(load(Object.fromEntries(Object.keys(complete).map((key) => [key, blank]))).SMTP).toBeNull();
    }
  });

  it('reads a complete SMTP configuration', () => {
    expect(load(complete).SMTP).toEqual({
      host: 'smtp.example.com',
      port: 2525,
      security: 'none',
      auth: { user: 'smtp-login', pass: PASSWORD },
      from: { name: 'Ikrive', address: 'ikrive@example.com' },
    });
    for (const [value, name] of [
      ['Mi garaje <ikrive@example.com>', 'Mi garaje'],
      ['"Garaje, S.L." <ikrive@example.com>', 'Garaje, S.L.'],
      ['<ikrive@example.com>', 'Ikrive'],
    ] as const) {
      const config = load({ ...minimal, SMTP_FROM: value });
      expect(config.SMTP?.from, value).toEqual({ name, address: 'ikrive@example.com' });
      expect(config.SMTP?.auth).toBeNull();
    }
    for (const host of ['localhost', '192.168.1.10', '2001:db8::1', 'mail_relay']) {
      expect(load({ ...minimal, SMTP_HOST: host }).SMTP?.host).toBe(host);
    }
  });

  it('rejects an incomplete SMTP configuration naming the missing variables', () => {
    for (const key of ['SMTP_HOST', 'SMTP_FROM']) {
      const message = failure(without(key));
      expect(message).toMatch(/^Invalid configuration/);
      expect(message).toContain(`${key} is required`);
      for (const other of Object.keys(complete)) if (other !== key) expect(message).not.toContain(other);
    }
    // Any other variable on its own is an incomplete configuration, not an ignored one.
    for (const key of ['SMTP_PORT', 'SMTP_SECURITY', 'SMTP_USER', 'SMTP_PASSWORD']) {
      const message = failure({ [key]: complete[key] ?? '' });
      expect(message, key).toContain('SMTP_HOST is required');
      expect(message, key).toContain('SMTP_FROM is required');
    }
    expect(failure({ ...complete, SMTP_HOST: '  ' })).toContain('SMTP_HOST is required');
  });

  it('needs the SMTP user and password together', () => {
    expect(failure(without('SMTP_PASSWORD'))).toContain('SMTP_PASSWORD is required');
    expect(failure(without('SMTP_USER'))).toContain('SMTP_USER is required');
    expect(failure(without('SMTP_USER'))).not.toContain(PASSWORD);
    expect(failure(without('SMTP_PASSWORD'))).not.toContain('smtp-login');
  });

  it('rejects invalid SMTP values without showing them', () => {
    const invalid: Record<string, string[]> = {
      SMTP_HOST: ['smtp://mail.test', 'mail.test:587', 'mail test', 'mail.test/path', '[2001:db8::1]'],
      SMTP_PORT: ['0', '65536', '-25', '25.5', 'smtps', '0x19'],
      SMTP_SECURITY: ['ssl', 'true', 'STARTTLS'],
      SMTP_FROM: [
        'nobody',
        'a@mail.test, b@mail.test',
        'a@mail.test, Bob <b@mail.test>',
        'Bob <nobody>',
        'Bob <b@mail.test> x',
        'Bob\r\nBcc: c@mail.test <b@mail.test>',
        'a@b@mail.test',
        'a@mail.test:25',
      ],
    };
    for (const [key, values] of Object.entries(invalid)) {
      for (const value of values) {
        const message = failure({ ...complete, [key]: value });
        expect(message, value).toMatch(new RegExp(`^Invalid configuration[\\s\\S]*${key} must be`));
        // `0` and `true`-like values are too short to look for; the rest must not appear anywhere.
        if (value.length > 5) expect(message).not.toContain(value.trim());
        for (const secret of [PASSWORD, 'smtp-login', 'example.com']) expect(message).not.toContain(secret);
      }
    }
    const several = failure({ SMTP_HOST: 'a b', SMTP_PORT: 'x', SMTP_SECURITY: 'x', SMTP_FROM: 'x' });
    for (const key of Object.keys(invalid)) expect(several).toContain(`${key} must be`);
  });

  it('derives the SMTP port and security from each other', () => {
    for (const [port, security, expected] of [
      [undefined, undefined, { port: 587, security: 'starttls' }],
      ['465', undefined, { port: 465, security: 'tls' }],
      ['2525', undefined, { port: 2525, security: 'starttls' }],
      [undefined, 'tls', { port: 465, security: 'tls' }],
      [undefined, 'starttls', { port: 587, security: 'starttls' }],
      [undefined, 'none', { port: 587, security: 'none' }],
      ['465', 'starttls', { port: 465, security: 'starttls' }],
      ['25', 'none', { port: 25, security: 'none' }],
    ] as const) {
      const env = {
        ...minimal,
        ...(port && { SMTP_PORT: port }),
        ...(security && { SMTP_SECURITY: security }),
      };
      expect(load(env).SMTP, `${port} ${security}`).toMatchObject(expected);
    }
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
