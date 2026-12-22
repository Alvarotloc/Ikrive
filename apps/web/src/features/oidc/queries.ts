import { queryOptions, useMutation } from '@tanstack/react-query';
import { dataSource } from '@/lib/data-source';
import { queryKeys } from '@/lib/query-keys';

/**
 * Whether the server offers sign-in with an OIDC provider, and its name, and whether it can reset passwords.
 * Always refetched (`staleTime: 0`): the server can turn OIDC on, or get its provider back, without the app
 * restarting.
 */
export const authConfigQuery = queryOptions({
  queryKey: queryKeys.authConfig,
  queryFn: () => dataSource().oidc.config(),
  staleTime: 0,
});

/** Whether the signed-in account has its OIDC identity linked. */
export const oidcLinkedQuery = queryOptions({
  queryKey: queryKeys.oidcLinked,
  queryFn: () => dataSource().oidc.linked(),
});

/** Starts linking the account: resolves to the provider's URL, where the page has to navigate. */
export function useStartOidcLink() {
  return useMutation({ mutationFn: () => dataSource().oidc.startLink() });
}
