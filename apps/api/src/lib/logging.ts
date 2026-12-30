import { AsyncLocalStorage } from 'node:async_hooks';
import { inspect } from 'node:util';
import type { FastifyRequest } from 'fastify';

/** Where the logger writes (one JSON line per call). */
export interface LogStream {
  write(line: string): void;
}

/** Prefix of the public iCal feed: the rest of the path is the token, a secret. */
const CALENDAR_FEED_PREFIX = '/api/calendar/';
export const REDACTED_CALENDAR_FEED_URL = `${CALENDAR_FEED_PREFIX}***.ics`;

/** OIDC endpoints: their query carries `code` and `state`. */
const OIDC_PREFIXES = ['/api/auth/callback/', '/api/auth/oidc/'];
const REDACTED_QUERY = '?***';

/** Any run this long of hex digits looks like a secret (the feed token has 80). UUIDs have hyphens. */
const LONG_HEX_RUN = /[0-9a-f]{32,}/gi;
const REDACTED_HEX = '***';

/** Start of the query or the fragment, also percent-encoded. */
const QUERY_START = /[?#]|%3f|%23/i;

/** Decodes each ASCII escape on its own, so a malformed one elsewhere does not keep the rest encoded. */
const decodeAscii = (value: string) =>
  value.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

const isOidcPath = (path: string) => {
  const normalized = decodeAscii(path).replace(/\/+/g, '/').toLowerCase();
  return OIDC_PREFIXES.some((prefix) => normalized.startsWith(prefix));
};

/** Whether the URL is of the OIDC endpoints, as written or as the auth bridge resolves it (`x/../oidc`). */
const isOidcTarget = (url: string) =>
  isOidcPath(url) || (URL.canParse(url, 'http://host') && isOidcPath(new URL(url, 'http://host').pathname));

/** Origin of a target in absolute form, as the router drops it: it does not need to be a valid one. */
const ABSOLUTE_FORM_ORIGIN = /^https?:\/\/.*?\//i;

const isOidcUrl = (url: string) => isOidcTarget(url) || isOidcTarget(url.replace(ABSOLUTE_FORM_ORIGIN, '/'));

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Path normalized for the prefix check: decoded (so `%63alendar` cannot slip past), with repeated
 * slashes collapsed (`//api//calendar/`) and lowercased (`/API/Calendar/`).
 */
const normalizedPath = (url: string) =>
  safeDecode(url.split(/[?#]/, 1)[0] ?? '')
    .replace(/\/+/g, '/')
    .toLowerCase();

const redactHexRuns = (value: string) => value.replace(LONG_HEX_RUN, REDACTED_HEX);

/**
 * URL as it can be logged: any URL under the calendar feed (token, querystring, malformed path,
 * percent-encoded, repeated slashes or other casing) becomes `/api/calendar/***.ics`, so the feed
 * token never reaches the logs. As defense in depth, any run of 32+ hex digits elsewhere in the URL
 * (also once decoded) is replaced by `***`. The query of the OIDC endpoints becomes
 * `?***`. Other URLs are logged unchanged.
 */
export function redactUrl(url: string): string {
  if (normalizedPath(url).startsWith(CALENDAR_FEED_PREFIX)) return REDACTED_CALENDAR_FEED_URL;
  const queryStart = url.search(QUERY_START);
  if (queryStart !== -1 && isOidcUrl(url)) return `${redactHex(url.slice(0, queryStart))}${REDACTED_QUERY}`;
  return redactHex(url);
}

function redactHex(url: string): string {
  const redacted = redactHexRuns(url);
  const decoded = safeDecode(redacted);
  return redactHexRuns(decoded) === decoded ? redacted : redactHexRuns(decoded);
}

/** Fastify's default `req` serializer with the URL redacted. */
export function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    version:
      typeof request.headers['accept-version'] === 'string' ? request.headers['accept-version'] : undefined,
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

/**
 * What to log of an unexpected error of a request. On the OIDC endpoints, only its type, its code and
 * where it was thrown: the message, the cause or any property may carry the query (`input` of an
 * invalid URL).
 */
export function loggableError(error: Error, url: string) {
  return isOidcUrl(url) ? describeError(error) : error;
}

/** Only the frames: if the message was changed later, the rest of the original one is still there. */
const stackFrames = (stack: string) =>
  stack
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .map((line) => `\n${line}`)
    .join('');

/** Type, code and place of an error, without its message or its properties. */
function describeError(error: Error & { code?: unknown }) {
  const { message, stack, code } = error;
  const text = typeof stack === 'string' ? stack : '';
  const messageStart = text.lastIndexOf(message);
  return {
    err: {
      type: error.constructor?.name ?? 'Error',
      ...(typeof code === 'string' ? { code } : {}),
      stack: messageStart === -1 ? '' : stackFrames(text.slice(messageStart + message.length)),
    },
  };
}

const oidcRequest = new AsyncLocalStorage<true>();

/** Runs Better Auth for a request. During those of the OIDC endpoints it logs no value of the request. */
export const withAuthLogging = <T>(path: string, run: () => T): T =>
  isOidcTarget(path) ? oidcRequest.run(true, run) : run();

/** Whether this is running for a request of the OIDC endpoints. */
export const isOidcRequest = () => oidcRequest.getStore() === true;

/** Ours, for the errors Better Auth does not expect. */
export const UNEXPECTED_AUTH_ERROR = 'Unexpected error';

/**
 * Texts Better Auth 1.7.16 logs on the OIDC endpoints that are literals in its code. Any other is
 * taken for one built with values of the request (`Invalid callbackURL: ${url}`).
 */
const FIXED_AUTH_MESSAGES = new Set([
  UNEXPECTED_AUTH_ERROR,
  // The callback (`api/routes/callback.mjs` and `oauth2/callback.mjs`).
  'INVALID_CALLBACK_REQUEST',
  'State not found',
  'Code not found',
  'OAuth provider not found',
  'OAuth issuer mismatch',
  'OAuth id_token nonce binding required but no expected nonce was found in state',
  'Failed to validate authorization code',
  'Unable to get user info',
  'Unable to derive provider account identity',
  'No callback URL found',
  'Provider "oidc" did not return an email. Either request the provider\'s email scope, or create a placeholder via `mapProfileToUser`. See https://www.better-auth.com/docs/concepts/oauth#handling-providers-without-email',
  // Results of `handleOAuthUserInfo`, logged by the callback.
  'unable_to_link_account',
  'account_not_linked',
  'unable_to_update_account',
  'signup_disabled',
  'unable_to_create_user',
  'unable_to_create_session',
  'email_not_verified',
  // The state (`oauth2/state.mjs`) and the account (`oauth2/link-account.mjs`).
  'Failed to create verification',
  'Failed to parse state',
  'Better auth was unable to query your database.\nError: ',
  'OAuth account references a missing user. Repair the account before retrying authentication.',
  'Unable to link account',
  'Unable to link account - untrusted provider',
  'Unable to create OAuth user',
  // The session that `/oidc/complete` reads (`api/routes/session.mjs`).
  'INTERNAL_SERVER_ERROR',
  // `validateUserInfo`, the `user` parameter and the rate limit, which warns only once per process.
  'validateUserInfo callback threw',
  'Error parsing JSON',
  'Rate limiting could not determine a client IP and is falling back to a single shared per-path bucket. Ensure your runtime forwards a trusted client IP header, then set `advanced.ipAddress.ipAddressHeaders` or `advanced.ipAddress.trustedProxies` so the address can be resolved.',
]);

/** Control and format characters, and line and paragraph separators: what can forge a line or drive a terminal. */
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const SHORT_ESCAPES: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/** Text with those characters written as visible ones (`\n`, `\u{85}`), so it is a single line. */
export function escapeControl(text: string): string {
  return text.replace(
    UNSAFE_CHARACTERS,
    (char) => SHORT_ESCAPES[char] ?? `\\u{${char.codePointAt(0)?.toString(16)}}`,
  );
}

type AuthLogMethod = (message: string, ...args: unknown[]) => void;

/**
 * Logs what Better Auth asks for through `write`. On the OIDC endpoints, only the fixed messages and the
 * description of the errors; of any other message, where it was logged. On the others everything, but
 * escaped, in one line and as a single argument: `console` would interpret the `%` of the message.
 */
export function writeAuthLog(write: AuthLogMethod, message: string, args: unknown[]) {
  if (!isOidcRequest()) {
    const values = [message, ...args].map((value) => (typeof value === 'string' ? value : inspect(value)));
    return write(escapeControl(values.join(' ')));
  }
  const errors = args.filter((arg) => arg instanceof Error).map(describeError);
  if (FIXED_AUTH_MESSAGES.has(message)) return write(message, ...errors);
  return write('(message not shown)', ...errors, { loggedAt: describeError(new Error('here')).err.stack });
}

/** Logger options of the server; `stream` lets tests capture the output. */
export function loggerOptions(level: string, stream?: LogStream) {
  return {
    level,
    serializers: { req: serializeRequest },
    // Node adds the bytes of a malformed request to its error, which Fastify logs with `trace`.
    redact: { paths: ['err.rawPacket'], remove: true },
    ...(stream ? { stream } : {}),
  };
}
