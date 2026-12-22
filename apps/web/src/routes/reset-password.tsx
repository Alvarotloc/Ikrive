import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ikrive/shared';
import { createFileRoute, Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthLayout } from '@/features/auth/auth-layout';
import {
  type ResetPasswordForm,
  resetPasswordError,
  resetPasswordSchema,
  resetTokenFrom,
} from '@/features/auth/password-reset';
import { requireServer } from '@/features/mobile/require-server';
import { RouteErrorScreen } from '@/features/pwa/route-error';
import { authClient } from '@/lib/auth-client';

/**
 * Where the link of the mail lands: `#token=<single-use token>`. It does not redirect with a session: the
 * link can be opened in a browser that still has one.
 */
export const Route = createFileRoute('/reset-password')({
  beforeLoad: () => requireServer(),
  component: ResetPasswordPage,
  errorComponent: RouteErrorScreen,
});

function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hash } = useLocation();
  // Kept only here: the fragment leaves the URL and the history below. `null` is a link of no use.
  const [token, setToken] = useState(() => resetTokenFrom(hash));

  useEffect(() => {
    if (!hash) return;
    // Also when the page was already open: a link that only changes the fragment does not reload it.
    setToken(resetTokenFrom(hash));
    void navigate({ to: '/reset-password', hash: '', replace: true });
  }, [hash, navigate]);

  return (
    <AuthLayout title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      {token === null ? (
        <div className="grid gap-4">
          <p className="text-sm text-destructive" role="alert">
            {t('auth.reset.invalidLink')}
          </p>
          <Button asChild variant="outline">
            <Link to="/forgot-password">{t('auth.reset.requestNew')}</Link>
          </Button>
        </div>
      ) : (
        <NewPasswordForm token={token} onInvalidLink={() => setToken(null)} />
      )}
    </AuthLayout>
  );
}

function NewPasswordForm({ token, onInvalidLink }: { token: string; onInvalidLink: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { queryClient } = Route.useRouteContext();
  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ newPassword }) => {
    try {
      const { error } = await authClient.resetPassword({ newPassword, token });
      if (error) {
        const { field, key } = resetPasswordError(error);
        if (field === 'link') return onInvalidLink();
        form.setError(field, { message: t(key, { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH }) });
        return;
      }
    } catch {
      form.setError('root', { message: t('auth.forgot.error') });
      return;
    }
    // Every session of the account is closed: if this browser had one, the login must ask again.
    queryClient.clear();
    toast.success(t('auth.reset.changed'));
    await navigate({ to: '/login', replace: true });
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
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
      <Button type="submit" disabled={isSubmitting}>
        {t('auth.reset.submit')}
      </Button>
    </form>
  );
}
