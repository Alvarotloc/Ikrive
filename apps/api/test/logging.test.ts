import { connect } from 'node:net';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import {
  escapeControl,
  loggableError,
  loggerOptions,
  REDACTED_CALENDAR_FEED_URL,
  redactUrl,
  writeAuthLog,
} from '../src/lib/logging';
import errorsPlugin from '../src/plugins/errors';
import { createTestApp, listenRaw, signUp } from './helpers';
import { createFakeIdp, OIDC_ENV } from './oidc-provider';

const TOKEN = 'ab'.repeat(40);

describe('redactUrl', () => {
  it('hides any calendar feed path', () => {
    for (const url of [
      `/api/calendar/${TOKEN}.ics`,
      `/api/calendar/${TOKEN}.ics?foo=bar`,
      `/api/calendar/${TOKEN}`,
      `/api/calendar/${TOKEN.slice(3)}.ical#x`,
      '/api/calendar/not-a-token/at/all.ics',
      `/api/%63alendar/${TOKEN}.ics`,
      '/api/calendar/%E0%A4%A.ics',
      `//api/calendar/${TOKEN}.ics`,
      `/api//calendar/${TOKEN}.ics`,
      `///api///calendar///${TOKEN}.ics?x=1`,
      `/API/calendar/${TOKEN}.ics`,
      `/Api/Calendar/${TOKEN.toUpperCase()}.ICS`,
      `/api%2Fcalendar/${TOKEN}.ics`,
      `%2F%2Fapi%2F%2Fcalendar%2F${TOKEN}.ics`,
    ]) {
      expect(redactUrl(url)).toBe(REDACTED_CALENDAR_FEED_URL);
    }
  });

  it('keeps other urls', () => {
    for (const url of [
      '/api/settings/calendar-feed',
      '/api/vehicles?archived=true',
      '/api/calendar',
      '/',
      '/api/vehicles/0b6f1c9e-3a7d-4c1e-9f2a-8d5b6e7c1a2b',
      '/api/vehicles/0b6f1c9e-3a7d-4c1e-9f2a-8d5b6e7c1a2b/schedules?since=2026-01-01',
      `/api/files/${'a'.repeat(31)}`,
    ]) {
      expect(redactUrl(url)).toBe(url);
    }
  });

  it('hides long hex runs anywhere in the url', () => {
    expect(redactUrl(`/api/other/${TOKEN}`)).toBe('/api/other/***');
    expect(redactUrl(`/api/vehicles?t=${TOKEN.toUpperCase()}&x=1`)).toBe('/api/vehicles?t=***&x=1');
    expect(redactUrl(`/x/${'f'.repeat(32)}/y/${'0'.repeat(40)}`)).toBe('/x/***/y/***');
    const encoded = [...TOKEN].map((char, index) =>
      index % 2 ? char : `%${char.charCodeAt(0).toString(16)}`,
    );
    const redacted = redactUrl(`/api/other/${encoded.join('')}`);
    expect(redacted).not.toContain(TOKEN.slice(0, 32));
    expect(redacted).toBe('/api/other/***');
  });
});

describe('OIDC urls', () => {
  it('redacts the OIDC query', () => {
    const secret = 'code=s3cret&state=st4te';
    for (const path of [
      '/api/auth/callback/oidc',
      '/api/auth/callback/other',
      '/api/auth/oidc/login',
      '/api/auth/oidc/complete',
      '/api/auth/%63allback/oidc',
      '/api/auth/c%61llback/%6Fidc',
      '/api%2Fauth%2Fcallback%2Foidc',
      '/api/auth/%63allback/%E0%A4%A',
      '/API/Auth/CALLBACK/oidc',
      '/api/auth/OIDC/complete',
      '//api//auth///callback//oidc',
      '/api/auth/oidc//complete',
      '/api/auth/x/../callback/oidc',
      '/api/auth/x/%2e%2E/oidc/complete',
      '/api/auth//../callback/oidc',
      '/api/auth/x%3F/../callback/oidc',
      '/api/auth/x\\..\\oidc\\complete',
      'http://localhost/api/auth/callback/oidc',
      'http://localhost:99999/api/auth/callback/oidc',
      'http://[/%61pi/auth/../../api/auth/oidc/login',
      'https:///api/auth/callback/oidc',
    ]) {
      const redacted = redactUrl(`${path}?${secret}`);
      expect(redacted, path).not.toMatch(/s3cret|st4te/);
      expect(redacted, path).toMatch(/\?\*\*\*$/);
    }
    expect(redactUrl(`/api/auth/callback/oidc?${secret}`)).toBe('/api/auth/callback/oidc?***');
    expect(redactUrl(`/api/auth/callback/oidc#${secret}`)).toBe('/api/auth/callback/oidc?***');
    expect(redactUrl(`/api/auth/callback/oidc%3F${secret}`)).toBe('/api/auth/callback/oidc?***');
  });

  it('keeps OIDC urls without a query and the query of other urls', () => {
    for (const url of [
      '/api/auth/oidc/login',
      '/api/auth/get-session?disableCookieCache=true',
      '/api/auth/callback?x=1',
      '/api/public/auth-config?x=1',
    ]) {
      expect(redactUrl(url)).toBe(url);
    }
  });
});

describe('request logs', () => {
  it('never log the calendar feed token', async () => {
    const lines: string[] = [];
    const { app } = await createTestApp({}, { logStream: { write: (line: string) => lines.push(line) } });
    const { cookie } = await signUp(app);
    const enabled = await app.inject({
      method: 'POST',
      url: '/api/settings/calendar-feed',
      headers: { cookie },
    });
    const url = new URL((enabled.json() as { url: string }).url);
    const token = /([0-9a-f]{80})\.ics$/.exec(url.pathname)?.[1] ?? '';
    expect(token).toHaveLength(80);

    const ok = await app.inject({ method: 'GET', url: `${url.pathname}?alarm=1` });
    expect(ok.statusCode).toBe(200);
    const missing = await app.inject({ method: 'GET', url: `/api/calendar/${token.slice(1)}.ics` });
    expect(missing.statusCode).toBe(404);
    const nested = await app.inject({ method: 'GET', url: `/api/calendar/${token}/x.ics` });
    expect(nested.statusCode).toBe(404);

    const output = lines.join('');
    expect(output).not.toContain(token);
    expect(output).not.toContain(token.slice(1));
    expect(output).not.toContain(token.slice(0, 16));
    const urls = lines
      .map((line) => JSON.parse(line) as { req?: { url?: string } })
      .flatMap((entry) => (entry.req?.url ? [entry.req.url] : []));
    expect(urls.filter((logged) => logged === REDACTED_CALENDAR_FEED_URL)).toHaveLength(3);
    expect(urls).toContain('/api/settings/calendar-feed');
  });
});

describe.each([
  ['with OIDC', OIDC_ENV],
  ['without OIDC', {}],
])('OIDC request logs, %s', (_name, env) => {
  const SECRET_QUERY = 'code=s3cret&state=st4te';
  const PATHS = [
    '/api/auth/callback/oidc',
    '/api/auth/callback/other',
    '/api/auth/oidc/login',
    '/api/auth/oidc/complete',
  ];

  async function setup(extraEnv: Record<string, string> = {}) {
    const lines: string[] = [];
    const { app, db } = await createTestApp(
      { ...env, ...extraEnv },
      { fetch: createFakeIdp().fetch, logStream: { write: (line: string) => lines.push(line) } },
    );
    return { app, db, lines, ...(await listenRaw(app)) };
  }

  it.each<[string, Record<string, string>]>([
    ['Host with a space', { host: 'a b' }],
    ['Host with an invalid port', { host: 'h:99999' }],
    ['Host with credentials', { host: 'user:password@h' }],
    ['X-Forwarded-Host with a space', { 'x-forwarded-host': 'a b' }],
    ['X-Forwarded-Host with an invalid port', { 'x-forwarded-host': 'h:99999' }],
    ['X-Forwarded-Host with credentials', { 'x-forwarded-host': 'user@h' }],
    ['X-Forwarded-Proto with a space', { 'x-forwarded-proto': 'ht tp' }],
  ])('never carry the query and answer 400: %s', async (_case, headers) => {
    const { app, lines, send } = await setup();
    for (const path of PATHS) {
      const response = await send(`${path}?${SECRET_QUERY}`, { headers });
      expect(response.status, path).toBe(400);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.body).not.toMatch(/s3cret|st4te/);
    }
    await app.close();
    expect(lines.filter((line) => line.includes('?***'))).toHaveLength(PATHS.length);
    expect(lines.join('')).not.toMatch(/s3cret|st4te/);
  });

  it('never carry the query of a target in absolute form', async () => {
    const { app, lines, send } = await setup();
    for (const origin of [
      'http://h:99999',
      'http://[',
      'http://user:password@localhost',
      'http://',
      'http://h',
      'http://h?x=1',
      'http://%zz',
      'http://a%20b',
    ]) {
      for (const path of [...PATHS, `/%61pi/auth/../..${PATHS[0]}`]) {
        expect((await send(`${origin}${path}?${SECRET_QUERY}`)).status, origin).toBeLessThan(500);
      }
    }
    await app.close();
    expect(lines.join('')).toContain('?***');
    expect(lines.join('')).not.toMatch(/s3cret|st4te/);
  });

  it.each(['a malformed header', 'too large headers'])('never carry the raw packet: %s', async (kind) => {
    const { app, lines, port } = await setup({ LOG_LEVEL: 'trace' });
    const socket = connect(port, '127.0.0.1');
    const header = kind === 'a malformed header' ? 'bad header' : `x: ${'x'.repeat(64 * 1024)}`;
    socket.on('error', () => {}).resume();
    socket.write(`GET ${PATHS[0]}?${SECRET_QUERY} HTTP/1.1\r\nhost: h\r\n${header}\r\n\r\n`);
    // Not `once`: it would reject with the reset of the connection.
    await new Promise((resolve) => socket.once('close', resolve));
    await app.close();
    const output = lines.join('');
    expect(output).toContain('client ');
    expect(output).not.toMatch(/s3cret|st4te/);
    expect(output).not.toContain([...Buffer.from('s3cret')].join(','));
  });
});

it('logs what failed on the OIDC endpoints without the error values', async () => {
  const lines: string[] = [];
  const app = Fastify({ logger: loggerOptions('info', { write: (line: string) => lines.push(line) }) });
  await app.register(errorsPlugin);
  /** Whatever throws, and wherever it keeps the URL. */
  const fail = (url: string) => {
    const error = new AggregateError([new Error(url)], `failed ${url}\n    at ${url}`, {
      cause: Object.assign(new Error(`cause ${url}`), { input: url }),
    });
    throw Object.assign(error, { code: 'ERR_TEST', input: url, nested: { url } });
  };
  app.get('/*', (request) => fail(request.url));

  const query = '?code=s3cret&state=st4te';
  for (const path of ['/api/auth/callback/oidc', '/api/auth/oidc/login', '/%61pi/auth/oidc/complete']) {
    lines.length = 0;
    expect((await app.inject(`${path}${query}`)).statusCode).toBe(500);
    const output = lines.join('');
    expect(output).not.toMatch(/s3cret|st4te/);
    expect(output).toContain('"type":"AggregateError"');
    expect(output).toContain('"code":"ERR_TEST"');
    expect(output).toContain('logging.test.ts');
  }

  // Other routes keep the whole error.
  lines.length = 0;
  await app.inject('/api/vehicles?x=visible');
  expect(lines.join('')).toContain('failed /api/vehicles?x=visible');
});

it('describes an error of the OIDC endpoints that is not as expected', () => {
  const url = '/api/auth/callback/oidc?code=s3cret';
  const renamed = new Error(`s3cret ${url}`);
  // Node writes the message in the stack when it is first read.
  expect(renamed.stack).toContain('s3cret');
  renamed.message = 'Error';
  const { err } = loggableError(renamed, url) as { err: { stack: string } };
  expect(err.stack).toMatch(/^\n\s+at .*logging\.test\.ts/);
  expect(err.stack).not.toContain('s3cret');
  const noStack = Object.assign(new Error('s3cret'), { stack: 7 });
  expect(loggableError(noStack as unknown as Error, url)).toEqual({ err: { type: 'Error', stack: '' } });
  const noPrototype = Object.assign(Object.create(null), { message: 's3cret', stack: 's3cret' });
  expect(loggableError(noPrototype, url)).toEqual({ err: { type: 'Error', stack: '' } });
});

describe('Better Auth log', () => {
  const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

  it('escapes what cannot be seen', () => {
    for (const [char, escaped] of [
      ['\r', '\\r'],
      ['\n', '\\n'],
      ['\t', '\\t'],
      ['\u001b', '\\u{1b}'],
      ['\u007f', '\\u{7f}'],
      ['\u0085', '\\u{85}'],
      ['\u009b', '\\u{9b}'],
      ['\u2028', '\\u{2028}'],
      ['\u2029', '\\u{2029}'],
      ['\u202e', '\\u{202e}'],
      // Outside the basic plane.
      ['\u{e0001}', '\\u{e0001}'],
    ] as const) {
      expect(escapeControl(`a${char}b${char}`)).toBe(`a${escaped}b${escaped}`);
    }
    for (const text of [
      'Invalid origin: https://x.example/?a=1&b=%0a',
      'áéíóú ñ ç €',
      '🚗 日本',
      '\\n',
      '',
    ]) {
      expect(escapeControl(text)).toBe(text);
    }
    // Joined with U+200D, a format character.
    expect(escapeControl('👨\u200d🔧')).toBe('👨\\u{200d}🔧');
  });

  it('writes one line per entry', () => {
    const logged = (message: string, ...args: unknown[]) => {
      const calls: unknown[][] = [];
      writeAuthLog((...written) => calls.push(written), message, args);
      expect(calls).toEqual([[expect.any(String)]]);
      const text = String(calls[0]?.[0]);
      expect(text).not.toMatch(UNSAFE);
      return text;
    };

    expect(logged('a\nFORGED\u0085')).toBe('a\\nFORGED\\u{85}');
    expect(logged('a', 'b\r\nFORGED\u001b[31m')).toBe('a b\\r\\nFORGED\\u{1b}[31m');
    expect(logged('a', { value: `${'x'.repeat(80)}\nFORGED\u2028` })).toContain('FORGED\\u{2028}');

    const error = Object.assign(new TypeError('failed\nFORGED message'), { input: 'x\nFORGED property' });
    error.cause = new Error('why\nFORGED cause');
    const text = logged('Unexpected error', error);
    expect(text).toMatch(/^Unexpected error TypeError: failed\\nFORGED message\\n {4}at .*logging\.test\.ts/);
    expect(text).toContain('FORGED property');
    expect(text).toContain('Error: why\\n');
    expect(text).toContain('FORGED cause');

    expect(logged('%s and %o', 'one', { two: 2 })).toBe('%s and %o one { two: 2 }');
  });
});
