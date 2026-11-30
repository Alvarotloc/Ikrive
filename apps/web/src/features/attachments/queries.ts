import type { AttachmentEntityType } from '@ikrive/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { dataSource } from '@/lib/data-source';
import { queryKeys } from '@/lib/query-keys';

/** What the attachments belong to: a maintenance record (its invoices) or a document (its files). */
export interface AttachmentParent {
  entityType: AttachmentEntityType;
  vehicleId: string;
  entityId: string;
}

const attachmentsOf = (entityType: AttachmentEntityType) =>
  entityType === 'maintenance' ? dataSource().attachments : dataSource().documentAttachments;

const attachmentsKey = ({ entityType, vehicleId, entityId }: AttachmentParent) =>
  entityType === 'maintenance'
    ? queryKeys.vehicles.attachments(vehicleId, entityId)
    : queryKeys.vehicles.documentAttachments(vehicleId, entityId);

export const attachmentsQuery = (parent: AttachmentParent) =>
  queryOptions({
    queryKey: attachmentsKey(parent),
    queryFn: () => attachmentsOf(parent.entityType).list(parent.vehicleId, parent.entityId),
  });

/** One file per request (the API takes a single `file` part). `entityId` is a variable: on create it comes later. */
export function useUploadAttachment(entityType: AttachmentEntityType, vehicleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entityId, file }: { entityId: string; file: File }) =>
      attachmentsOf(entityType).upload(vehicleId, entityId, file),
    onSuccess: (_, { entityId }) =>
      queryClient.invalidateQueries({ queryKey: attachmentsKey({ entityType, vehicleId, entityId }) }),
  });
}

export function useDeleteAttachment(parent: AttachmentParent) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attachmentId: string) =>
      attachmentsOf(parent.entityType).remove(parent.vehicleId, parent.entityId, attachmentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: attachmentsKey(parent) }),
  });
}
