import { queryOptions } from '@tanstack/react-query';
import { dataSource } from '@/lib/data-source';
import { queryKeys } from '@/lib/query-keys';

/** Whether the signed-in account has a password, i.e. it does not only sign in with OIDC. */
export const hasPasswordQuery = queryOptions({
  queryKey: queryKeys.hasPassword,
  queryFn: () => dataSource().account.hasPassword(),
});
