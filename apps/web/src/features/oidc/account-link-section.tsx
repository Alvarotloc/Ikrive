import { useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiError } from '@/lib/api-client';
import { goTo } from '@/lib/external-navigation';
import { authConfigQuery, oidcLinkedQuery, useStartOidcLink } from './queries';

/**
 * Settings card (web only: linking needs the session cookie) to link the account to the server's OIDC
 * provider, with whether it is linked. Linking again is allowed. Nothing without OIDC, nor while the config
 * loads or when it fails: the rest of Settings never waits for it.
 */
export function AccountLinkSection() {
  const { data } = useQuery(authConfigQuery);
  const provider = data?.oidc;
  if (!provider) return null;
  return <LinkCard name={provider.name} />;
}

function LinkCard({ name }: { name: string }) {
  const { t } = useTranslation();
  const linked = useQuery(oidcLinkedQuery);
  const startLink = useStartOidcLink();

  const link = async () => {
    let url: string;
    try {
      ({ url } = await startLink.mutateAsync());
    } catch (error) {
      const unavailable = error instanceof ApiError && error.problem.status === 503;
      toast.error(t(unavailable ? 'auth.oidcErrors.provider_unavailable' : 'common.error'));
      return;
    }
    goTo(url);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{t('settings.oidc.title', { name })}</CardTitle>
          {linked.data !== undefined &&
            (linked.data ? (
              <Badge variant="status">{t('settings.oidc.linked')}</Badge>
            ) : (
              <Badge variant="stamp">{t('settings.oidc.notLinked')}</Badge>
            ))}
        </div>
        <CardDescription>{t('settings.oidc.description', { name })}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" onClick={link} disabled={startLink.isPending}>
          <KeyRound aria-hidden />
          {linked.data ? t('settings.oidc.relink') : t('settings.oidc.link', { name })}
        </Button>
      </CardContent>
    </Card>
  );
}
