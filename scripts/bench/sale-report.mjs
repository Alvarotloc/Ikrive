// Times the sale report of the production API bundle (`apps/api/dist/server.js`, without the stand-ins of
// the tests): seeds the cross-mode scenario (`packages/shared/src/sale-report-pdf/cross-scenario.ts`) with
// no invoices and asks for its PDF 1 + 8 times, one request after another. No dependencies: Node >= 22.
// Usage: pnpm --filter @ikrive/api build && node scripts/bench/sale-report.mjs
// Prints one JSON line: { firstMs, medianMs, runs, bytes, node, cpu }.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const serverEntry = join(root, 'apps/api/dist/server.js');
/** Requests after the first (cold) one. The route allows 10 per minute. */
const RUNS = 8;
const HEALTH_TIMEOUT_MS = 30_000;

// Copied from `cross-scenario.ts` (this script does not import TypeScript).
const SETTINGS = { locale: 'es', currency: 'EUR', distanceUnit: 'km', timezone: 'Europe/Madrid' };
const VEHICLE = {
  make: 'Seat',
  model: 'Ibiza',
  version: 'FR 1.0 TSI',
  year: 2019,
  fuelType: 'gasoline',
  plate: '1234BCD',
  vin: 'VSSZZZ6JZKR000001',
};
const READINGS = [
  { date: '2024-01-10', value: 30_000 },
  { date: '2025-06-01', value: 52_000 },
];
const MAINTENANCE = [
  {
    date: '2024-03-01',
    odometer: 31_000,
    category: 'oil_change',
    title: 'Cambio de aceite',
    cost: 89.9,
    includeInReport: true,
  },
  {
    date: '2025-02-10',
    odometer: 48_000,
    category: 'tires',
    title: 'Neumáticos',
    cost: 420,
    includeInReport: true,
  },
  {
    date: '2025-04-01',
    category: 'repair',
    title: 'Reparación privada',
    cost: 80,
    includeInReport: false,
  },
];

if (!existsSync(serverEntry)) {
  console.error('bench: apps/api/dist/server.js is missing, run pnpm --filter @ikrive/api build first');
  process.exit(1);
}

/** A free TCP port on 127.0.0.1. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const port = await freePort();
const baseUrl = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-bench-'));

// Without WEB_DIST_DIR: the API alone.
const { WEB_DIST_DIR: _webDist, ...env } = process.env;
const child = spawn(process.execPath, [serverEntry], {
  cwd: root,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: {
    ...env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    BASE_URL: baseUrl,
    AUTH_SECRET: 'bench-test-secret-0123456789abcdefghijklmnop',
    DATA_DIR: dataDir,
    REMINDERS_ENABLED: 'false',
    LOG_LEVEL: 'warn',
  },
});
const childPid = child.pid;
let exited = false;
const exitedPromise = new Promise((resolve) => {
  child.on('exit', () => {
    exited = true;
    resolve();
  });
});

/** Stops the server this script started (only that PID) and removes its DATA_DIR. */
async function cleanUp() {
  if (!exited && childPid !== undefined) {
    process.kill(childPid, 'SIGTERM');
    await exitedPromise;
  }
  rmSync(dataDir, { recursive: true, force: true });
}

let cookie = '';

function request(path, init = {}) {
  const headers = { origin: baseUrl, ...(cookie ? { cookie } : {}), ...init.headers };
  return fetch(`${baseUrl}${path}`, { ...init, headers, signal: AbortSignal.timeout(30_000) });
}

/** POST/PATCH `payload` as JSON; throws unless the status is `status`. */
async function send(method, path, payload, status) {
  const response = await request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  if (response.status !== status)
    throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
  return { response, body: text ? JSON.parse(text) : null };
}

async function waitForHealth() {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (exited) throw new Error('the server exited before it was healthy');
    try {
      const response = await request('/api/health');
      if (response.status === 200) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`no healthy /api/health after ${HEALTH_TIMEOUT_MS / 1000}s`);
}

/** Time of one report request, in ms; checks the status and the PDF signature. */
async function timeReport(vehicleId) {
  const start = performance.now();
  const response = await request(`/api/vehicles/${vehicleId}/report.pdf`);
  const body = new Uint8Array(await response.arrayBuffer());
  const ms = performance.now() - start;
  if (response.status !== 200) throw new Error(`report.pdf: ${response.status}`);
  if (new TextDecoder('latin1').decode(body.subarray(0, 5)) !== '%PDF-') {
    throw new Error('report.pdf does not start with %PDF-');
  }
  return { ms, bytes: body.length };
}

try {
  await waitForHealth();
  const { response } = await send(
    'POST',
    '/api/auth/sign-up/email',
    { email: 'bench@example.com', name: 'Bench', password: 'correct-horse-battery' },
    200,
  );
  cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  await send('PATCH', '/api/settings', SETTINGS, 200);
  const { body: vehicle } = await send('POST', '/api/vehicles', VEHICLE, 201);
  for (const reading of READINGS) await send('POST', `/api/vehicles/${vehicle.id}/odometer`, reading, 201);
  for (const record of MAINTENANCE)
    await send('POST', `/api/vehicles/${vehicle.id}/maintenance`, record, 201);

  const first = await timeReport(vehicle.id);
  const runs = [];
  for (let run = 0; run < RUNS; run++) runs.push(Math.round((await timeReport(vehicle.id)).ms));

  console.log(
    JSON.stringify({
      firstMs: Math.round(first.ms),
      medianMs: median(runs),
      runs,
      bytes: first.bytes,
      node: process.version,
      cpu: cpus()[0]?.model ?? 'unknown',
    }),
  );
} catch (error) {
  console.error(`bench: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await cleanUp();
}
