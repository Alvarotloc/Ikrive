import { LOCALES, type Locale } from '@ikrive/shared';
import { useTranslation } from 'react-i18next';
import { isLocalMode } from '@/lib/app-mode';
import { getServerUrl } from '@/lib/server';

const toLocale = (language: string): Locale =>
  LOCALES.find((locale) => language === locale || language.startsWith(`${locale}-`)) ?? 'es';

/** What every calendar event built in the web needs besides its own data. */
export function useEventContext(): { baseUrl: string | null; locale: Locale } {
  const { i18n } = useTranslation();
  return {
    // The web of the server (server mode, e.g. in the mobile app) or this one: a link that works elsewhere.
    // Local mode has no web (the origin is the app's own `https://localhost`): no vehicle page link.
    baseUrl: isLocalMode() ? null : (getServerUrl() ?? window.location.origin),
    locale: toLocale(i18n.language),
  };
}
