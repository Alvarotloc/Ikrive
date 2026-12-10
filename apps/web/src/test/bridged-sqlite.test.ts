import { describe, expect, it } from 'vitest';
import { createBridgedSqlite } from './bridged-sqlite';
import { createMemorySqlite } from './memory-sqlite';

describe('createBridgedSqlite', () => {
  it('counts the calls as the device callback sends them to the plugin', async () => {
    const { callback, calls } = createBridgedSqlite(createMemorySqlite());
    await callback('create table t (a integer)', [], 'run');
    await callback('insert into t values (?)', [1], 'run');
    expect(await callback('insert into t values (?) returning a', [2], 'get')).toEqual({ rows: [2] });
    expect(await callback('select a from t order by a', [], 'all')).toEqual({ rows: [[1], [2]] });
    await callback('pragma foreign_keys = on', [], 'run');

    expect(calls).toEqual({ run: 2, query: 3 });
  });

  it('resolves every call after a macrotask', async () => {
    const { callback } = createBridgedSqlite(createMemorySqlite());
    const order: string[] = [];
    setTimeout(() => order.push('timer'), 0);

    await callback('select 1 as one', [], 'get');
    order.push('call');

    expect(order).toEqual(['timer', 'call']);
  });
});
