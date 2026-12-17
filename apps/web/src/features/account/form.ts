import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ikrive/shared';
import { z } from 'zod';
import i18n from '@/i18n';

/**
 * Form to change the password. The current one has the maximum too, so a `PASSWORD_TOO_LONG` of the API
 * can only be about the new one; not the minimum, which may have been another when it was chosen.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    confirmPassword: z.string(),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    error: () => i18n.t('settings.password.mismatch'),
  });

export type ChangePasswordForm = z.infer<typeof changePasswordSchema>;

export type ChangePasswordError = {
  field: 'currentPassword' | 'newPassword' | 'root';
  key:
    | 'settings.password.wrongCurrent'
    | 'settings.password.invalidNew'
    | 'settings.password.tooManyAttempts'
    | 'settings.password.error';
};

/** Where to show an error of Better Auth (or the whole form) and its translation key. */
export function changePasswordError(error: {
  status: number;
  code?: string | undefined;
}): ChangePasswordError {
  if (error.status === 429) return { field: 'root', key: 'settings.password.tooManyAttempts' };
  switch (error.code) {
    case 'INVALID_PASSWORD':
      return { field: 'currentPassword', key: 'settings.password.wrongCurrent' };
    case 'PASSWORD_TOO_SHORT':
    case 'PASSWORD_TOO_LONG':
      return { field: 'newPassword', key: 'settings.password.invalidNew' };
    default:
      return { field: 'root', key: 'settings.password.error' };
  }
}
