import type { CreateApiToken } from '@ikrive/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { dataSource } from '@/lib/data-source';
import { queryKeys } from '@/lib/query-keys';

/** Personal API tokens of the signed-in user, newest first; never their values. */
export const apiTokensQuery = queryOptions({
  queryKey: queryKeys.apiTokens,
  queryFn: () => dataSource().apiTokens.list(),
});

/**
 * Creates a token; its response carries the value, the only time it is known. `gcTime: 0` drops the mutation
 * (and that value) from the mutation cache as soon as nothing observes it, so it only lives in component state.
 */
export function useCreateApiToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateApiToken) => dataSource().apiTokens.create(body),
    gcTime: 0,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.apiTokens }),
  });
}

export function useRevokeApiToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dataSource().apiTokens.revoke(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.apiTokens }),
  });
}
