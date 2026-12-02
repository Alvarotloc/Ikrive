import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PENDING_KEY, PENDING_TTL_MS, savePendingLogin, takePendingLogin } from './pending';

/** `localStorage` for Node, where the unit tests run. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

const SERVER = 'https://ikrive.example.com';
const NOW = Date.parse('2026-12-02T10:00:00.000Z');

describe('pending OIDC login', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes the pending verifier once', () => {
    savePendingLogin('verifier-1', SERVER, NOW);

    expect(takePendingLogin(SERVER, NOW + 1000)).toBe('verifier-1');
    expect(takePendingLogin(SERVER, NOW + 1000)).toBeNull();
  });

  it('keeps only the last login', () => {
    savePendingLogin('verifier-1', SERVER, NOW);
    savePendingLogin('verifier-2', SERVER, NOW);

    expect(takePendingLogin(SERVER, NOW)).toBe('verifier-2');
  });

  it('rejects an expired verifier', () => {
    savePendingLogin('verifier-1', SERVER, NOW);
    expect(takePendingLogin(SERVER, NOW + PENDING_TTL_MS + 1)).toBeNull();

    savePendingLogin('verifier-2', SERVER, NOW);
    expect(takePendingLogin(SERVER, NOW + PENDING_TTL_MS)).toBe('verifier-2');
  });

  it('rejects a verifier of another server', () => {
    savePendingLogin('verifier-1', 'https://other.example.com', NOW);

    expect(takePendingLogin(SERVER, NOW)).toBeNull();
  });

  it('deletes the verifier even when rejected', () => {
    savePendingLogin('verifier-1', 'https://other.example.com', NOW);
    takePendingLogin(SERVER, NOW);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();

    savePendingLogin('verifier-2', SERVER, NOW);
    takePendingLogin(SERVER, NOW + PENDING_TTL_MS + 1);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('ignores a corrupt entry', () => {
    for (const raw of ['{', 'null', '"verifier"', JSON.stringify({ verifier: 1, serverUrl: SERVER })]) {
      localStorage.setItem(PENDING_KEY, raw);
      expect(takePendingLogin(SERVER, NOW)).toBeNull();
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    }
  });
});
