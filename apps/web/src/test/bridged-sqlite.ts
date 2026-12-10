import type { AsyncRemoteCallback } from 'drizzle-orm/sqlite-proxy';

/**
 * Copied from `lib/native-sqlite.ts` (which loads the Capacitor plugin): statements that return rows go
 * through the plugin's `query`, the rest through its `run`.
 */
const READ_STATEMENT = /^\s*(select|pragma|with)\b/i;
const RETURNING = /\breturning\b/i;

/** Calls that reached the engine, split as `deviceCallback` would send them to the plugin. */
export interface BridgeCalls {
  run: number;
  query: number;
}

/**
 * `inner` (usually `createMemorySqlite()`) as the device's plugin behaves: every call is counted with the
 * rule of `deviceCallback` and resolves after a macrotask, as a result coming back over the Capacitor
 * bridge does. So a long import is no longer one block of microtasks and the event loop can be measured.
 * Used by the speed measurement of the local CSV import (`*.perf.ts`).
 */
export function createBridgedSqlite(inner: AsyncRemoteCallback): {
  callback: AsyncRemoteCallback;
  calls: BridgeCalls;
} {
  const calls: BridgeCalls = { run: 0, query: 0 };
  const callback: AsyncRemoteCallback = async (sql, params, method) => {
    if (!READ_STATEMENT.test(sql) && !RETURNING.test(sql)) calls.run += 1;
    else calls.query += 1;
    await new Promise((resolve) => setTimeout(resolve, 0));
    return inner(sql, params, method);
  };
  return { callback, calls };
}
