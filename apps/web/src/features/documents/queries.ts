import type { CreateVehicleDocumentInput, UpdateVehicleDocumentInput } from '@ikrive/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { dataSource } from '@/lib/data-source';
import { queryKeys } from '@/lib/query-keys';

export const documentsQuery = (vehicleId: string) =>
  queryOptions({
    queryKey: queryKeys.vehicles.documents(vehicleId),
    queryFn: () => dataSource().documents.list(vehicleId),
  });

/** A document touches neither the odometer nor the statistics: only the documents (and their status) refresh. */
function useDocumentMutation<TVariables, TResult>(
  vehicleId: string,
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.vehicles.documents(vehicleId) }),
  });
}

export const useCreateDocument = (vehicleId: string) =>
  useDocumentMutation(vehicleId, (document: CreateVehicleDocumentInput) =>
    dataSource().documents.create(vehicleId, document),
  );

export const useUpdateDocument = (vehicleId: string) =>
  useDocumentMutation(
    vehicleId,
    ({ documentId, changes }: { documentId: string; changes: UpdateVehicleDocumentInput }) =>
      dataSource().documents.update(vehicleId, documentId, changes),
  );

export const useDeleteDocument = (vehicleId: string) =>
  useDocumentMutation(vehicleId, (documentId: string) =>
    dataSource().documents.remove(vehicleId, documentId),
  );
