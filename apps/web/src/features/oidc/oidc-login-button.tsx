import { useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { authConfigQuery } from './queries';
import { startOidcLogin } from './start-login';

/**
 * «Entrar con <provider>» under the password form, only when the server has OIDC on. Nothing while the
 * config loads or when it fails (an older server, no network): the password login does not wait for it.
 */
export function OidcLoginButton() {
  const { t } = useTranslation();
  const { data } = useQuery(authConfigQuery);
  const provider = data?.oidc;
  if (!provider) return null;

  const start = () => {
    startOidcLogin().catch(() => {
      // Only the app can fail here (the system browser did not open).
      toast.error(t('common.error'));
    });
  };

  return (
    <>
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span aria-hidden className="h-px flex-1 bg-border" />
        {t('auth.oidc.or')}
        <span aria-hidden className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="outline" className="w-full" onClick={start}>
        <KeyRound aria-hidden />
        {t('auth.oidc.signIn', { name: provider.name })}
      </Button>
    </>
  );
}
