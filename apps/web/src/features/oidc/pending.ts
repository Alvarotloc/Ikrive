/**
 * The verifier of the OIDC login the app has started and not finished yet («verifier pendiente»). It lives
 * in `localStorage`, like the session token, so it survives Android killing the WebView while the user is
 * in the system browser. There is only one: a new login overwrites it.
 */
import { z } from 'zod';

export const PENDING_KEY = 'ikrive.oidcPending';

/** As long as the server's `oidc_flow` cookie: after that, the server no longer completes that flow. */
export const PENDING_TTL_MS = 600_000;

const pendingSchema = z.object({ verifier: z.string(), serverUrl: z.string(), createdAt: z.number() });

/** Stores `verifier` as the pending login on `serverUrl`, replacing any other. */
export function savePendingLogin(verifier: string, serverUrl: string, now = Date.now()): void {
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, serverUrl, createdAt: now }));
}

/**
 * Reads **and always deletes** the pending login, so it is gone before any request and never outlives an
 * exchange, whether it succeeds or not. Returns its verifier only when it is still valid and was started on
 * `serverUrl`; a corrupt entry counts as none.
 */
export function takePendingLogin(serverUrl: string, now = Date.now()): string | null {
  const raw = localStorage.getItem(PENDING_KEY);
  localStorage.removeItem(PENDING_KEY);
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const pending = pendingSchema.safeParse(parsed);
  if (!pending.success) return null;
  const { verifier, serverUrl: startedOn, createdAt } = pending.data;
  const age = now - createdAt;
  if (startedOn !== serverUrl || age < 0 || age > PENDING_TTL_MS) return null;
  return verifier;
}
