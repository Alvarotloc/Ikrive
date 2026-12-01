import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

interface TurnRequest {
  /** Its turn, from the first time it is asked for. A promise: two calls at once wait for the same one. */
  turn?: Promise<void>;
  release?: () => void;
  /** Id of the user it was going to create. */
  created?: string;
  ended?: boolean;
}

export interface OidcTurn {
  /** Runs a request and, when it has ended, cleans up and gives its turn back. */
  run<T>(fn: () => Promise<T>): Promise<T>;
  /** Waits for the turn of the request in progress, which keeps it until it ends. Rejects without one. */
  take(): Promise<void>;
  /** Id for the user that the request in progress creates; `undefined` outside `run`. */
  newUserId(): string | undefined;
}

/**
 * Queue (FIFO) in which the OIDC callbacks write one at a time: Better Auth checks and inserts in separate
 * steps, without a transaction. `undo` gets the user that a request created, or tried to, before the next one
 * writes. It has no timeout: a request with the turn waits for nothing outside the process.
 */
export function createTurn(undo: (userId: string) => void): OidcTurn {
  const requests = new AsyncLocalStorage<TurnRequest>();
  let last = Promise.resolve();

  function acquire(request: TurnRequest): Promise<void> {
    const turn = last;
    let has = false;
    void turn.then(() => {
      has = true;
    });
    last = new Promise((resolve) => {
      // A request that ends while it is still waiting does not pass over the one that has the turn.
      request.release = () => (has ? resolve() : void turn.then(resolve));
    });
    return turn;
  }

  return {
    async run(fn) {
      const request: TurnRequest = {};
      try {
        return await requests.run(request, fn);
      } finally {
        request.ended = true;
        try {
          if (request.created) undo(request.created);
        } finally {
          request.release?.();
        }
      }
    },

    take() {
      const request = requests.getStore();
      if (!request || request.ended) return Promise.reject(new Error('No OIDC callback in progress'));
      request.turn ??= acquire(request);
      return request.turn;
    },

    newUserId() {
      const request = requests.getStore();
      if (!request || request.ended) return undefined;
      request.created = randomUUID();
      return request.created;
    },
  };
}
