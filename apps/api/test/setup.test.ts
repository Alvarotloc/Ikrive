import { randomBytes, scryptSync } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { account } from '../src/db/schema';
import { createTestApp, signUp } from './helpers';
import { inflateInto, TEST_SCRYPT_N, tinyInflate, tinyInflatePath } from './setup';

describe('test setup', () => {
  it('hashes passwords with the real scrypt at the test cost', async () => {
    const { app, db } = await createTestApp();
    await signUp(app);

    const [salt = '', hash] = db.select().from(account).get()?.password?.split(':') ?? [];
    const key = scryptSync('correct-horse-battery', salt, 64, { N: TEST_SCRYPT_N, r: 16, p: 1 });
    expect(hash).toBe(key.toString('hex'));
  });

  it('inflates the report fonts to the same bytes as tiny-inflate', async () => {
    // What fontkit gets when it imports it.
    expect((await import(tinyInflatePath)).default).toBe(inflateInto);

    const data = Buffer.from(`${'ikrive '.repeat(2_000)}${randomBytes(2_000).toString('hex')}`);
    const deflated = deflateRawSync(data);

    const replaced = Buffer.from(tinyInflate(deflated, new Uint8Array(data.length)));
    const native = inflateInto(deflated, new Uint8Array(data.length));

    expect(replaced.equals(data)).toBe(true);
    expect(replaced.equals(native)).toBe(true);
  });
});
