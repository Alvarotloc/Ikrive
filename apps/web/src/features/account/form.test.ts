import { describe, expect, it } from 'vitest';
import { type ChangePasswordForm, changePasswordError, changePasswordSchema } from './form';

const ofLength = (length: number) => 'x'.repeat(length);

/** Message of each issue by field path; empty if the form is valid. */
function issues(values: Partial<ChangePasswordForm>) {
  const newPassword = values.newPassword ?? 'new-horse-battery-staple';
  const result = changePasswordSchema.safeParse({
    currentPassword: 'correct-horse-battery',
    newPassword,
    confirmPassword: newPassword,
    ...values,
  });
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('changePasswordSchema', () => {
  it.each([
    [7, { newPassword: 'Debe tener al menos 8 caracteres.' }],
    [8, {}],
    [128, {}],
    [129, { newPassword: 'No puede superar los 128 caracteres.' }],
  ])('checks the length of the new password: %i', (length, expected) => {
    expect(issues({ newPassword: ofLength(length) })).toEqual(expected);
  });

  it('requires the current password, whatever its minimum was', () => {
    expect(issues({ currentPassword: '' })).toEqual({ currentPassword: 'Este campo es obligatorio.' });
    expect(issues({ currentPassword: 'x' })).toEqual({});
    expect(issues({ currentPassword: ofLength(129) })).toEqual({
      currentPassword: 'No puede superar los 128 caracteres.',
    });
  });

  it.each(['', 'New-horse-battery-staple', 'new-horse-battery-staple '])(
    'rejects a different repetition: "%s"',
    (confirmPassword) => {
      expect(issues({ confirmPassword })).toEqual({ confirmPassword: 'Las contraseñas no coinciden.' });
    },
  );
});

describe('changePasswordError', () => {
  it.each([
    [{ status: 400, code: 'INVALID_PASSWORD' }, 'currentPassword', 'settings.password.wrongCurrent'],
    [{ status: 400, code: 'PASSWORD_TOO_SHORT' }, 'newPassword', 'settings.password.invalidNew'],
    [{ status: 400, code: 'PASSWORD_TOO_LONG' }, 'newPassword', 'settings.password.invalidNew'],
    [{ status: 429 }, 'root', 'settings.password.tooManyAttempts'],
    [{ status: 401 }, 'root', 'settings.password.error'],
    [{ status: 400, code: 'CREDENTIAL_ACCOUNT_NOT_FOUND' }, 'root', 'settings.password.error'],
    [{ status: 500, code: 'SOMETHING_NEW' }, 'root', 'settings.password.error'],
  ])('maps %o', (error, field, key) => {
    expect(changePasswordError(error)).toEqual({ field, key });
  });
});
