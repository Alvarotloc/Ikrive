import { describe, expect, it } from 'vitest';
import {
  forgotPasswordErrorKey,
  resetPasswordError,
  resetPasswordSchema,
  resetTokenFrom,
} from './password-reset';

describe('resetTokenFrom', () => {
  it.each([
    ['#token=abcDEF123', 'abcDEF123'],
    ['token=abcDEF123', 'abcDEF123'],
    ['', null],
    ['#', null],
    ['#token=', null],
    ['#token=a%20b', null],
    ['#token=<b>', null],
    [`#token=${'x'.repeat(257)}`, null],
    ['#token=a&token=b', null],
    ['#token=a&other=b', null],
    ['#code=abc', null],
    ['#section', null],
  ])('reads "%s"', (hash, token) => {
    expect(resetTokenFrom(hash)).toBe(token);
  });
});

/** Message of each issue by field; empty if the form is valid. */
function issues(newPassword: string, confirmPassword = newPassword) {
  const result = resetPasswordSchema.safeParse({ newPassword, confirmPassword });
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('resetPasswordSchema', () => {
  it.each([
    [7, { newPassword: 'Debe tener al menos 8 caracteres.' }],
    [8, {}],
    [128, {}],
    [129, { newPassword: 'No puede superar los 128 caracteres.' }],
  ])('checks the length of the new password: %i', (length, expected) => {
    expect(issues('x'.repeat(length))).toEqual(expected);
  });

  it.each(['', 'New-horse-battery', 'new-horse-battery '])(
    'rejects a different repetition: "%s"',
    (confirmPassword) => {
      expect(issues('new-horse-battery', confirmPassword)).toEqual({
        confirmPassword: 'Las contraseñas no coinciden.',
      });
    },
  );
});

describe('forgotPasswordErrorKey', () => {
  it.each([
    [404, 'auth.forgot.unavailable'],
    [429, 'auth.forgot.tooManyAttempts'],
    [400, 'auth.forgot.error'],
    [403, 'auth.forgot.error'],
    [500, 'auth.forgot.error'],
  ])('maps %i', (status, key) => {
    expect(forgotPasswordErrorKey({ status })).toBe(key);
  });
});

describe('resetPasswordError', () => {
  it.each([
    [{ status: 400, code: 'INVALID_TOKEN' }, 'link', 'auth.reset.invalidLink'],
    [{ status: 400, code: 'USER_NOT_FOUND' }, 'link', 'auth.reset.invalidLink'],
    [{ status: 400, code: 'PASSWORD_TOO_SHORT' }, 'newPassword', 'settings.password.invalidNew'],
    [{ status: 400, code: 'PASSWORD_TOO_LONG' }, 'newPassword', 'settings.password.invalidNew'],
    [{ status: 429 }, 'root', 'auth.forgot.tooManyAttempts'],
    [{ status: 404 }, 'root', 'auth.forgot.error'],
    [{ status: 500, code: 'SOMETHING_NEW' }, 'root', 'auth.forgot.error'],
  ])('maps %o', (error, field, key) => {
    expect(resetPasswordError(error)).toEqual({ field, key });
  });
});
