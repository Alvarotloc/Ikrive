import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { startSession } from '@/features/auth/start-session';
import { authClient } from '@/lib/auth-client';
import { getServerUrl } from '@/lib/server';
import { parseAppLink } from './app-link';
import { exchangeErrorCode } from './error-code';
import { takePendingLogin } from './pending';

/**
 * Exchanges the one-time code for a session (the `set-auth-token` header, which `authClient` stores in server
 * mode). Resolves to the error code of a failure, `null` on success.
 */
async function exchange(code: string, codeVerifier: string) {
  try {
    const { error } = await authClient.$fetch('/oidc/exchange', {
      method: 'POST',
      body: { code, codeVerifier },
    });
    return error ? exchangeErrorCode(error) : null;
  } catch {
    // It never reached the server.
    return exchangeErrorCode({ status: 0 });
  }
}

/**
 * Native app only (mounted by the root route): the `com.ikrive.app://oidc` link that ends the OIDC login
 * started on the login screen, while the app runs or from cold. It acts only on a well-formed link and with
 * the pending verifier of a login started on this server, which it deletes before any request: anything
 * else is ignored and the app stays where it was. A code is exchanged for the session (then the dashboard),
 * an error opens the login with its message. Renders nothing.
 */
export function AppUrlHandler() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    let stop: (() => Promise<void>) | undefined;

    const open = async (url: string) => {
      const link = parseAppLink(url);
      if (!link) return;
      const serverUrl = getServerUrl();
      if (serverUrl === null) return;
      // Read and deleted at once: the same link twice (`appUrlOpen` and the launch URL) only acts once.
      const verifier = takePendingLogin(serverUrl);
      if (verifier === null) return;
      const error = 'error' in link ? link.error : await exchange(link.code, verifier);
      if (error) {
        await navigate({ to: '/login', search: { oidc_error: error } });
        return;
      }
      await startSession(queryClient);
      await navigate({ to: '/' });
    };

    void (async () => {
      const native = await import('@/lib/native-app-url');
      const remove = await native.onAppUrl((url) => {
        open(url).catch(() => {
          // Best effort: the user can start the login again.
        });
      });
      // Unmounted while subscribing (StrictMode runs effects twice): stop at once.
      if (active) stop = remove;
      else await remove();
    })().catch(() => {
      // The plugin failed: the links just open the app.
    });

    return () => {
      active = false;
      stop?.().catch(() => {
        // Nothing to undo: the listener is gone with the plugin.
      });
    };
  }, [queryClient, navigate]);

  return null;
}
