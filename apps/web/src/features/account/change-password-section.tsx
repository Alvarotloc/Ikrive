import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { authClient } from '@/lib/auth-client';
import { type ChangePasswordForm, changePasswordError, changePasswordSchema } from './form';
import { hasPasswordQuery } from './queries';

/**
 * Settings card to change the password. Nothing in an account that only signs in with OIDC, nor while that
 * loads or when it fails: the rest of Settings never waits for it.
 */
export function ChangePasswordSection() {
  const { data: hasPassword } = useQuery(hasPasswordQuery);
  if (!hasPassword) return null;
  return <ChangePasswordCard />;
}

function ChangePasswordCard() {
  const { t } = useTranslation();
  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      // It closes every session and opens a new one: the browser replaces the cookie and, in server mode,
      // `authClient` keeps the new token.
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (error) {
        const { field, key } = changePasswordError(error);
        form.setError(field, { message: t(key, { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH }) });
        return;
      }
    } catch {
      form.setError('root', { message: t('settings.password.error') });
      return;
    }
    form.reset();
    toast.success(t('settings.password.changed'));
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.password.title')}</CardTitle>
        <CardDescription>{t('settings.password.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid max-w-sm gap-5" noValidate>
          <FormField
            id="currentPassword"
            label={t('settings.password.current')}
            error={errors.currentPassword?.message}
          >
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              {...form.register('currentPassword')}
            />
          </FormField>
          <FormField id="newPassword" label={t('settings.password.new')} error={errors.newPassword?.message}>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              {...form.register('newPassword')}
            />
          </FormField>
          <FormField
            id="confirmPassword"
            label={t('settings.password.confirm')}
            error={errors.confirmPassword?.message}
          >
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
            />
          </FormField>
          {errors.root && (
            <p className="text-sm text-destructive" role="alert">
              {errors.root.message}
            </p>
          )}
          <div>
            <Button type="submit" disabled={isSubmitting}>
              {t('settings.password.submit')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
