import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthLayout } from '@/features/auth/auth-layout';
import {
  type ForgotPasswordForm,
  forgotPasswordErrorKey,
  forgotPasswordSchema,
} from '@/features/auth/password-reset';
import { meQuery } from '@/features/auth/queries';
import { requireServer } from '@/features/mobile/require-server';
import { RouteErrorScreen } from '@/features/pwa/route-error';
import { authClient } from '@/lib/auth-client';

export const Route = createFileRoute('/forgot-password')({
  beforeLoad: async ({ context }) => {
    requireServer();
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: '/' });
  },
  component: ForgotPasswordPage,
  errorComponent: RouteErrorScreen,
});

function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [sent, setSent] = useState(false);
  const form = useForm<ForgotPasswordForm>({ resolver: zodResolver(forgotPasswordSchema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    try {
      const { error } = await authClient.requestPasswordReset({ email });
      if (error) return form.setError('root', { message: t(forgotPasswordErrorKey(error)) });
    } catch {
      return form.setError('root', { message: t('auth.forgot.error') });
    }
    // The same whether the account exists or not: the server does not tell.
    setSent(true);
  });

  return (
    <AuthLayout title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      <div className="grid gap-4">
        {sent ? (
          <p className="leading-relaxed" role="status">
            {t('auth.forgot.sent')}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <FormField id="email" label={t('auth.email')} error={errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
            </FormField>
            {errors.root && (
              <p className="text-sm text-destructive" role="alert">
                {errors.root.message}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {t('auth.forgot.submit')}
            </Button>
          </form>
        )}
        <p className="text-center text-sm">
          <Link to="/login" className="font-semibold underline-offset-4 hover:underline">
            {t('auth.forgot.backToLogin')}
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
