import { zodResolver } from '@hookform/resolvers/zod';
import { type ApiToken, type CreateApiToken, createApiTokenSchema } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Loader2 } from 'lucide-react';
import { type MouseEvent, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { CopyUrlField } from '@/components/copy-url-field';
import { FormField } from '@/components/form-field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useFormat } from '@/lib/format';
import { isNativeApp } from '@/lib/platform';
import { apiUrl } from '@/lib/server';
import { apiTokensQuery, useCreateApiToken, useRevokeApiToken } from './queries';

/** Expiry presets; the empty option («No expiry», the default) sends no `expiresInDays`. */
const EXPIRY_DAYS = [30, 90, 180, 365] as const;

type FormOutput = z.output<typeof createApiTokenSchema>;

/** The value of a token right after creating it, with its id to hide it if that token is revoked. */
interface CreatedToken {
  id: string;
  token: string;
}

/**
 * Settings card of the personal API tokens: create one, copy its value (only known right after creating
 * it, kept in this component's state and nowhere else) and list or revoke them.
 */
export function ApiTokensSection() {
  const { t } = useTranslation();
  const [created, setCreated] = useState<CreatedToken>();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('apiTokens.title')}</CardTitle>
        <CardDescription>{t('apiTokens.description')}</CardDescription>
        <ApiDocsLink />
      </CardHeader>
      <CardContent className="grid gap-5">
        <CreateTokenForm onCreated={setCreated} />
        {created && (
          <CopyUrlField
            url={created.token}
            label={t('apiTokens.valueLabel')}
            hint={t('apiTokens.valueHint')}
            copiedMessage={t('apiTokens.copied')}
          />
        )}
        <TokenList onRevoked={(id) => setCreated((current) => (current?.id === id ? undefined : current))} />
      </CardContent>
    </Card>
  );
}

/**
 * Link to the API reference of the server (`/api/docs`, public). The web opens it in a new tab; the app, in
 * the system browser, where the configured server is not the origin of the page.
 */
function ApiDocsLink() {
  const { t } = useTranslation();
  const native = isNativeApp();
  const url = apiUrl('/api/docs');

  const openNative = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    try {
      const { openInBrowser } = await import('@/lib/native-browser');
      await openInBrowser(url);
    } catch {
      toast.error(t('apiTokens.docsError'));
    }
  };

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={native ? openNative : undefined}
      className="self-start rounded-sm text-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {t('apiTokens.docs')}
      <ExternalLink aria-hidden className="ml-1.5 inline size-4 align-text-bottom" />{' '}
      <span className="sr-only">{t(native ? 'apiTokens.docsInBrowser' : 'apiTokens.docsInNewTab')}</span>
    </a>
  );
}

function CreateTokenForm({ onCreated }: { onCreated: (created: CreatedToken) => void }) {
  const { t } = useTranslation();
  const create = useCreateApiToken();
  const form = useForm<CreateApiToken, unknown, FormOutput>({
    resolver: zodResolver(createApiTokenSchema),
    defaultValues: { name: '', expiresInDays: undefined },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (body) => {
    try {
      const { id, token } = await create.mutateAsync(body);
      onCreated({ id, token });
      form.reset();
    } catch {
      toast.error(t('apiTokens.createError'));
    }
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-start" noValidate>
      <FormField id="api-token-name" label={t('apiTokens.name')} error={errors.name?.message}>
        <Input id="api-token-name" autoComplete="off" {...form.register('name')} />
      </FormField>
      <FormField id="api-token-expiry" label={t('apiTokens.expiry')}>
        <Select
          id="api-token-expiry"
          {...form.register('expiresInDays', {
            // «No expiry» is the empty option: no `expiresInDays` at all, not `NaN`.
            setValueAs: (value: string | number | undefined) =>
              value === '' || value === undefined ? undefined : Number(value),
          })}
        >
          <option value="">{t('apiTokens.noExpiry')}</option>
          {EXPIRY_DAYS.map((days) => (
            <option key={days} value={days}>
              {t('apiTokens.days', { count: days })}
            </option>
          ))}
        </Select>
      </FormField>
      {/* Aligned with the controls, not with their labels. */}
      <div className="sm:pt-7">
        <Button type="submit" variant="accent" disabled={create.isPending}>
          {create.isPending ? <Loader2 aria-hidden className="animate-spin" /> : <KeyRound aria-hidden />}
          {create.isPending ? t('apiTokens.creating') : t('apiTokens.create')}
        </Button>
      </div>
    </form>
  );
}

/** With `useQuery` and not in the route loader: if the list fails, only this card shows it. */
function TokenList({ onRevoked }: { onRevoked: (id: string) => void }) {
  const { t } = useTranslation();
  const { data: tokens, isPending, isError } = useQuery(apiTokensQuery);

  if (isPending) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>;
  if (isError) return <p className="text-sm text-destructive">{t('apiTokens.loadError')}</p>;
  if (tokens.length === 0) return <p className="text-sm text-muted-foreground">{t('apiTokens.empty')}</p>;
  return (
    <ul className="divide-y border-t">
      {tokens.map((token) => (
        <TokenRow key={token.id} token={token} onRevoked={onRevoked} />
      ))}
    </ul>
  );
}

function TokenRow({ token, onRevoked }: { token: ApiToken; onRevoked: (id: string) => void }) {
  const { t } = useTranslation();
  const format = useFormat();
  const expired = token.expiresAt !== null && new Date(token.expiresAt) <= new Date();

  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="grid min-w-0 flex-1 basis-56 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold break-words">{token.name}</span>
          {expired && <Badge variant="warning">{t('apiTokens.expired')}</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          {t('apiTokens.createdOn', { date: format.dateTime(token.createdAt) })}
        </p>
        <p className="text-sm text-muted-foreground">
          {token.lastUsedAt
            ? t('apiTokens.lastUsed', { date: format.dateTime(token.lastUsedAt) })
            : t('apiTokens.neverUsed')}
        </p>
        <p className="text-sm text-muted-foreground">
          {token.expiresAt === null
            ? t('apiTokens.noExpiry')
            : t(expired ? 'apiTokens.expiredOn' : 'apiTokens.expiresOn', {
                date: format.dateTime(token.expiresAt),
              })}
        </p>
      </div>
      <RevokeDialog token={token} onRevoked={onRevoked} />
    </li>
  );
}

function RevokeDialog({ token, onRevoked }: { token: ApiToken; onRevoked: (id: string) => void }) {
  const { t } = useTranslation();
  const revoke = useRevokeApiToken();

  const confirm = async () => {
    try {
      await revoke.mutateAsync(token.id);
      onRevoked(token.id);
      toast.success(t('apiTokens.revoked'));
    } catch {
      toast.error(t('apiTokens.revokeError'));
    }
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="shrink-0 text-destructive hover:text-destructive"
          disabled={revoke.isPending}
        >
          {t('apiTokens.revoke')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{t('apiTokens.revokeTitle', { name: token.name })}</AlertDialogTitle>
        <AlertDialogDescription>{t('apiTokens.revokeDescription')}</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogCancel asChild>
            <Button type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button type="button" variant="destructive" onClick={confirm}>
              {t('apiTokens.revoke')}
            </Button>
          </AlertDialogAction>
        </DialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
