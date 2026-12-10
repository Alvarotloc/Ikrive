import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';

/** Cost of the password hashes in tests. Better Auth uses `N: 16384`, with no setting of its own for it. */
export const TEST_SCRYPT_N = 16;

// Nearly every test signs up a user, and hashing the password took about 65 of the 75 ms of CPU of preparing
// its app; with several suites running at once, most tests just waited for the thread pool. Passwords are
// still hashed and verified by Better Auth with the real scrypt and its other parameters: only the cost,
// which is slow on purpose, is lower. `scryptSync` and the app outside tests are untouched.
const { scrypt } = crypto;
const cheapScrypt: typeof crypto.scrypt = (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
  ...rest: [crypto.ScryptOptions, ScryptCallback] | [ScryptCallback]
) => {
  const [options, callback] = rest.length === 2 ? rest : [{}, rest[0]];
  scrypt(password, salt, keylen, { ...options, N: TEST_SCRYPT_N }, callback);
};
type ScryptCallback = (error: Error | null, derivedKey: NonSharedBuffer) => void;

crypto.scrypt = cheapScrypt;
// Updates the named export, which is what Better Auth imports.
syncBuiltinESMExports();
