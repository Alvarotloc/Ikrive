import crypto from 'node:crypto';
import Module, { createRequire, syncBuiltinESMExports } from 'node:module';
import { inflateRawSync } from 'node:zlib';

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

// Rendering a PDF took two thirds of its time inflating the report fonts: they are WOFF, and fontkit inflates
// the whole glyph table again for each glyph, with `tiny-inflate`, in JavaScript. Node's zlib gives the same
// bytes; it takes the place of that module (a single function) before fontkit, which is not loaded yet,
// imports it.
const requireFromPdfkit = createRequire(createRequire(import.meta.url).resolve('pdfkit'));
const requireFromFontkit = createRequire(requireFromPdfkit.resolve('fontkit'));

/** Inflates `source` into `target`, like the module it replaces. */
export function inflateInto(source: Uint8Array, target: Uint8Array): Uint8Array {
  target.set(inflateRawSync(source, { maxOutputLength: target.length }));
  return target;
}

/** The module replaced, which `requireFromFontkit` loads, and what fontkit gets instead. */
export const tinyInflatePath = requireFromFontkit.resolve('tiny-inflate');
export const tinyInflate = requireFromFontkit(tinyInflatePath) as typeof inflateInto;
// A module of its own: `import` would still see the first `exports` of the one already loaded.
const replacement = new Module(tinyInflatePath);
replacement.exports = inflateInto;
replacement.loaded = true;
requireFromFontkit.cache[tinyInflatePath] = replacement;
