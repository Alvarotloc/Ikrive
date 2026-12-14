import { Cron } from 'croner';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

/** An origin as sent in the `Origin` header: `scheme://host[:port]`, without path, query, fragment or wildcard. */
const ORIGIN_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s*]+$/i;

/** Optional text: surrounding spaces do not count and a blank value is the same as no value. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

/** Variables that OIDC needs together: none of them works without the others. */
const OIDC_REQUIRED = ['OIDC_ISSUER_URL', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'] as const;

/** Whether croner accepts the pattern (5 or 6 fields); a paused job is never scheduled. */
function isCronPattern(value: string): boolean {
  try {
    new Cron(value, { paused: true }).stop();
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_OIDC_PROVIDER_NAME = 'SSO';

/** OIDC login (`config.OIDC`); without its variables, OIDC is off. */
export interface OidcConfig {
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  /** Name of the provider shown on the login page. */
  providerName: string;
}

/** An `http(s)` URL without credentials, query or fragment. */
function isIssuerUrl(value: string): boolean {
  if (/[?#]/.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return /^https?:$/.test(url.protocol) && !url.username && !url.password;
}

const INSECURE_DEV_SECRET = 'ikrive-insecure-development-secret-change-me';

const envObjectSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  BASE_URL: z.url().default('http://localhost:3000'),
  AUTH_SECRET: z.string().min(32).optional(),
  DATA_DIR: z.string().default('./data'),
  DISABLE_SIGNUP: booleanString.default(false),
  /** Schedules the hourly reminders job in `server.ts`. */
  REMINDERS_ENABLED: booleanString.default(true),
  /** Schedule of the backup job (cron pattern, process time zone); blank or unset = no automatic backups. */
  BACKUP_CRON: optionalText.refine((value) => value === undefined || isCronPattern(value), {
    message: 'BACKUP_CRON must be a valid cron pattern',
  }),
  /** Number of backups kept in `DATA_DIR/backups`; older ones are deleted after each backup. */
  BACKUP_RETENTION: z.coerce.number().int().min(1).default(7),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(20),
  /** Total size, in MB of stored files, of the invoices appended to one sale report. */
  REPORT_MAX_ANNEX_MB: z.coerce.number().int().positive().default(100),
  /** Size, in MB, of an uploaded export zip and of the uncompressed files the import reads from it. */
  IMPORT_MAX_MB: z.coerce.number().int().positive().default(1024),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Origins of native/other-origin clients (CORS + Better Auth trustedOrigins). Empty string = none. */
  TRUSTED_ORIGINS: z
    .string()
    .default('capacitor://localhost,https://localhost')
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(ORIGIN_PATTERN, 'Expected origins like scheme://host[:port]'))),
  /** Directory with the built SPA. When set, the API also serves the frontend. */
  WEB_DIST_DIR: z.string().optional(),
  OIDC_ISSUER_URL: optionalText,
  OIDC_CLIENT_ID: optionalText,
  OIDC_CLIENT_SECRET: optionalText,
  OIDC_PROVIDER_NAME: optionalText,
});

/** Keys of the environment the API reads (documented in `docs/self-hosting.md`). */
export const ENV_VARIABLES = Object.keys(envObjectSchema.shape);

type OidcEnv = Pick<z.infer<typeof envObjectSchema>, (typeof OIDC_REQUIRED)[number] | 'OIDC_PROVIDER_NAME'>;

/** OIDC configuration, `null` when it is off; adds an issue for each variable that is missing or invalid. */
function parseOidc(env: OidcEnv, ctx: z.RefinementCtx): OidcConfig | null {
  const { OIDC_ISSUER_URL: issuerUrl, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = env;
  if (!issuerUrl && !clientId && !clientSecret && !env.OIDC_PROVIDER_NAME) return null;
  for (const key of OIDC_REQUIRED) {
    if (env[key]) continue;
    ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required to enable OIDC` });
  }
  if (issuerUrl && !isIssuerUrl(issuerUrl)) {
    ctx.addIssue({
      code: 'custom',
      path: ['OIDC_ISSUER_URL'],
      message: 'OIDC_ISSUER_URL must be an http(s) URL without credentials, query or fragment',
    });
  }
  if (!issuerUrl || !clientId || !clientSecret) return null;
  return {
    issuerUrl,
    clientId,
    clientSecret,
    providerName: env.OIDC_PROVIDER_NAME ?? DEFAULT_OIDC_PROVIDER_NAME,
  };
}

const envSchema = envObjectSchema.transform((env, ctx) => {
  const { OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_PROVIDER_NAME, ...rest } = env;
  if (!env.AUTH_SECRET && env.NODE_ENV === 'production') {
    ctx.addIssue({
      code: 'custom',
      path: ['AUTH_SECRET'],
      message: 'AUTH_SECRET is required in production',
    });
  }
  // Every issue at once; any of them makes the parse fail, whatever is returned.
  const OIDC = parseOidc({ OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_PROVIDER_NAME }, ctx);
  return { ...rest, AUTH_SECRET: env.AUTH_SECRET ?? INSECURE_DEV_SECRET, OIDC };
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
