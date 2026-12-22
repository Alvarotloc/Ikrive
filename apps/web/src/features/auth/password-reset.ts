import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ikrive/shared';
import { z } from 'zod';
import i18n from '@/i18n';

export const forgotPasswordSchema = z.object({ email: z.email() });
export type ForgotPasswordForm = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    confirmPassword: z.string(),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    error: () => i18n.t('settings.password.mismatch'),
  });
export type ResetPasswordForm = z.infer<typeof resetPasswordSchema>;

/** Wide enough for the tokens of any version of the server (today, 24 letters and digits). */
const TOKEN = /^[A-Za-z0-9_-]{1,256}$/;

/** The token of `/reset-password#token=…` (with or without the `#`), or `null` for any other fragment. */
export function resetTokenFrom(hash: string): string | null {
  const entries = [...new URLSearchParams(hash.replace(/^#/, ''))];
  if (entries.length !== 1) return null;
  const [[name, value]] = entries as [[string, string]];
  return name === 'token' && TOKEN.test(value) ? value : null;
}

/** Translation key of a failed request of the link. 404: the server has no SMTP, or no longer has it. */
export function forgotPasswordErrorKey(error: {
  status: number;
}): 'auth.forgot.unavailable' | 'auth.forgot.tooManyAttempts' | 'auth.forgot.error' {
  if (error.status === 404) return 'auth.forgot.unavailable';
  return error.status === 429 ? 'auth.forgot.tooManyAttempts' : 'auth.forgot.error';
}

export type ResetPasswordError = {
  /** `link`: the link is of no use any more and the form with it. */
  field: 'newPassword' | 'root' | 'link';
  key:
    | 'settings.password.invalidNew'
    | 'auth.reset.invalidLink'
    | 'auth.forgot.tooManyAttempts'
    | 'auth.forgot.error';
};

/** Where to show an error of Better Auth when saving the new password, and its translation key. */
export function resetPasswordError(error: { status: number; code?: string | undefined }): ResetPasswordError {
  if (error.status === 429) return { field: 'root', key: 'auth.forgot.tooManyAttempts' };
  switch (error.code) {
    case 'INVALID_TOKEN':
    case 'USER_NOT_FOUND':
      return { field: 'link', key: 'auth.reset.invalidLink' };
    case 'PASSWORD_TOO_SHORT':
    case 'PASSWORD_TOO_LONG':
      return { field: 'newPassword', key: 'settings.password.invalidNew' };
    default:
      return { field: 'root', key: 'auth.forgot.error' };
  }
}
