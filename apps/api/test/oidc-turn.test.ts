import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { createTurn, type OidcTurn } from '../src/oidc/turn';

/** A promise resolved from outside. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets every microtask that is already queued run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A request that has the turn until `open` is called. */
async function holdTurn(turn: OidcTurn) {
  const { open, opened } = gate();
  const taken = gate();
  const request = turn.run(async () => {
    await turn.take();
    taken.open();
    await opened;
  });
  await taken.opened;
  return async () => {
    open();
    await request;
  };
}

/** Whether a new request gets the turn without waiting for anybody. */
async function isFree(turn: OidcTurn) {
  let taken = false;
  void turn.run(async () => {
    await turn.take();
    taken = true;
  });
  await settle();
  return taken;
}

describe('takes a turn once per request', () => {
  it('in two calls in a row', async () => {
    const turn = createTurn(() => {});
    let done = false;
    void turn.run(async () => {
      await turn.take();
      await turn.take();
      done = true;
    });
    await settle();
    expect(done).toBe(true);
    expect(await isFree(turn)).toBe(true);
  });

  it('in two calls at once, while another request has it', async () => {
    const turn = createTurn(() => {});
    const release = await holdTurn(turn);
    const passed: string[] = [];
    const request = turn.run(() =>
      Promise.all(['first', 'second'].map((name) => turn.take().then(() => passed.push(name)))),
    );
    await settle();
    expect(passed).toEqual([]);

    await release();
    await settle();
    expect(passed).toEqual(['first', 'second']);
    await request;
    expect(await isFree(turn)).toBe(true);
  });

  it('in the order in which they asked for it', async () => {
    const turn = createTurn(() => {});
    const release = await holdTurn(turn);
    const order: number[] = [];
    let running = 0;
    const requests = [1, 2, 3].map((name) =>
      turn.run(async () => {
        await turn.take();
        running++;
        order.push(name);
        await settle();
        expect(running).toBe(1);
        running--;
      }),
    );
    await release();
    await Promise.all(requests);
    expect(order).toEqual([1, 2, 3]);
  });
});

describe('gives the turn back', () => {
  it('after a success', async () => {
    const turn = createTurn(() => {});
    const result = await turn.run(async () => {
      await turn.take();
      return 'response';
    });
    expect(result).toBe('response');
    expect(await isFree(turn)).toBe(true);
  });

  it.each([true, false])('after an error (turn taken: %s)', async (take) => {
    const turn = createTurn(() => {});
    const request = turn.run(async () => {
      if (take) await turn.take();
      throw new Error('boom');
    });
    await expect(request).rejects.toThrow('boom');
    expect(await isFree(turn)).toBe(true);
  });

  it('when the request ends while it waits, without passing over the one that has it', async () => {
    const turn = createTurn(() => {});
    const release = await holdTurn(turn);
    await turn.run(async () => {
      void turn.take();
    });
    let taken = false;
    const next = turn.run(async () => {
      await turn.take();
      taken = true;
    });
    await settle();
    expect(taken).toBe(false);
    await release();
    await next;
    expect(taken).toBe(true);
  });

  it('when the cleanup throws', async () => {
    const turn = createTurn(() => {
      throw new Error('cannot clean up');
    });
    const request = turn.run(async () => {
      await turn.take();
      turn.newUserId();
    });
    await expect(request).rejects.toThrow('cannot clean up');
    expect(await isFree(turn)).toBe(true);
  });
});

it('cleans up before the next turn', async () => {
  let waiting: Promise<void> | undefined;
  const seen: string[] = [];
  const undo = vi.fn(() => {
    seen.push(inspect(waiting));
  });
  const turn = createTurn(undo);
  const { open, opened } = gate();
  let id: string | undefined;
  const first = turn.run(async () => {
    await turn.take();
    id = turn.newUserId();
    await opened;
  });
  const second = turn.run(async () => {
    waiting = turn.take();
    await waiting;
    seen.push('next');
  });
  open();
  await Promise.all([first, second]);
  expect(seen).toEqual([expect.stringContaining('<pending>'), 'next']);
  expect(inspect(waiting)).not.toContain('<pending>');
  // Only for the request that created a user, with its id.
  expect(id).toMatch(/^[\da-f-]{36}$/);
  expect(undo.mock.calls).toEqual([[id]]);
});

describe('refuses a turn outside a request', () => {
  it('without a request', async () => {
    const turn = createTurn(() => {});
    await expect(turn.take()).rejects.toThrow('No OIDC callback in progress');
    expect(turn.newUserId()).toBeUndefined();
    expect(await isFree(turn)).toBe(true);
  });

  it('from a task that outlives it', async () => {
    const undo = vi.fn();
    const turn = createTurn(undo);
    const { open, opened } = gate();
    let late: Promise<unknown> = Promise.resolve();
    await turn.run(async () => {
      late = opened.then(() => {
        expect(turn.newUserId()).toBeUndefined();
        return turn.take();
      });
    });
    const rejected = expect(late).rejects.toThrow('No OIDC callback in progress');
    open();
    await rejected;
    expect(undo).not.toHaveBeenCalled();
    expect(await isFree(turn)).toBe(true);
  });
});
