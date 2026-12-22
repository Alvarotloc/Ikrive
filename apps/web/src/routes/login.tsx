import { zodResolver } from '@hookform/resolvers/zod';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthLayout } from '@/features/auth/auth-layout';
import { ForgotPasswordLink } from '@/features/auth/forgot-password-link';
import { meQuery } from '@/features/auth/queries';
import { signInErrorKey } from '@/features/auth/sign-in-error';
import { startSession } from '@/features/auth/start-session';
import { requireServer } from '@/features/mobile/require-server';
import { ServerLink } from '@/features/mobile/server-link';
import { toOidcErrorCode } from '@/features/oidc/error-code';
import { OidcLoginButton } from '@/features/oidc/oidc-login-button';
import { RouteErrorScreen } from '@/features/pwa/route-error';
import { authClient } from '@/lib/auth-client';

const loginSchema = z.object({ email: z.email(), password: z.string().min(1) });
type LoginForm = z.infer<typeof loginSchema>;

export const Route = createFileRoute('/login')({
  // Where a failed OIDC login lands (`?oidc_error=<code>`); anyone can craft it, so any text is read as a code.
  validateSearch: z.object({ oidc_error: z.string().optional().catch(undefined) }),
  beforeLoad: async ({ context }) => {
    requireServer();
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: '/' });
  },
  component: LoginPage,
  errorComponent: RouteErrorScreen,
});

function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { queryClient } = Route.useRouteContext();
  const { oidc_error: oidcError } = Route.useSearch();
  // The message of a failed OIDC login, read once: the URL is cleaned below and a sign-in replaces it.
  const [error, setError] = useState<string | null>(() =>
    oidcError === undefined ? null : t(`auth.oidcErrors.${toOidcErrorCode(oidcError)}`),
  );
  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (oidcError === undefined) return;
    // Also when the login was already open (the app gets back the error of its OIDC login here).
    setError(t(`auth.oidcErrors.${toOidcErrorCode(oidcError)}`));
    // Not again on a reload, nor in the history: the message stays in the state.
    void navigate({ to: '/login', search: {}, replace: true });
  }, [oidcError, navigate, t]);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { error } = await authClient.signIn.email(values);
    if (error) return setError(t(signInErrorKey(error)));
    await startSession(queryClient);
    await navigate({ to: '/' });
  });

  return (
    <AuthLayout title={t('auth.login')} subtitle={t('auth.loginSubtitle')}>
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <FormField id="email" label={t('auth.email')} error={form.formState.errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
        </FormField>
        <FormField id="password" label={t('auth.password')} error={form.formState.errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            {...form.register('password')}
          />
        </FormField>
        <ForgotPasswordLink />
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {t('auth.login')}
        </Button>
        <OidcLoginButton />
        <p className="text-center text-sm text-muted-foreground">
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-semibold text-foreground underline-offset-4 hover:underline">
            {t('auth.register')}
          </Link>
        </p>
        <ServerLink />
      </form>
    </AuthLayout>
  );
}
