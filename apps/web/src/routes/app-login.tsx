import { createFileRoute, useLocation, useNavigate } from '@tanstack/react-router';
import { Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Warning } from '@/components/warning';
import { AuthLayout } from '@/features/auth/auth-layout';
import { appLinkUrl, parseAppLoginFragment } from '@/features/oidc/app-link';

/**
 * Where the OIDC login of the app ends, in the system browser: `#code=<one-time code>` or `#error=<code>`.
 * Public (no session: the session is the app's). The app opens only with a tap on a real link, the gesture
 * Chrome needs to open a custom scheme, so a login that someone else started never reaches the app by itself.
 */
export const Route = createFileRoute('/app-login')({
  component: AppLoginPage,
});

function AppLoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hash } = useLocation();
  // Read once: the fragment leaves the URL and the history below, and the page keeps it.
  const [result] = useState(() => parseAppLoginFragment(hash));

  useEffect(() => {
    if (hash) void navigate({ to: '/app-login', hash: '', replace: true });
  }, [hash, navigate]);

  return (
    <AuthLayout title={t('appLogin.title')} subtitle={t('appLogin.subtitle')}>
      <div className="grid gap-4">
        {result === null ? (
          <p className="text-sm text-muted-foreground">{t('appLogin.nothing')}</p>
        ) : 'code' in result ? (
          <>
            <Warning>{t('appLogin.warning')}</Warning>
            <Button asChild variant="accent">
              <a href={appLinkUrl(result)}>
                <Smartphone aria-hidden />
                {t('appLogin.open')}
              </a>
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-destructive" role="alert">
              {t(`auth.oidcErrors.${result.error}`)}
            </p>
            <Button asChild variant="outline">
              <a href={appLinkUrl(result)}>
                <Smartphone aria-hidden />
                {t('appLogin.back')}
              </a>
            </Button>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
