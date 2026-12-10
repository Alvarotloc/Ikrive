import { scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { account } from '../src/db/schema';
import { createTestApp, signUp } from './helpers';
import { TEST_SCRYPT_N } from './setup';

describe('test setup', () => {
  it('hashes passwords with the real scrypt at the test cost', async () => {
    const { app, db } = await createTestApp();
    await signUp(app);

    const [salt = '', hash] = db.select().from(account).get()?.password?.split(':') ?? [];
    const key = scryptSync('correct-horse-battery', salt, 64, { N: TEST_SCRYPT_N, r: 16, p: 1 });
    expect(hash).toBe(key.toString('hex'));
  });
});
