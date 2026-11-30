import type { AttachmentEntityType } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { clientConfigQuery } from '@/lib/client-config';
import { ATTACHMENT_TEXTS, exceedsUploadLimit, uploadErrorKey, uploadSequentially } from './attachments';
import { useUploadAttachment } from './queries';

/**
 * Uploads shared by the attachments dialog and the forms with pending files: drops files over the
 * server limit as they are chosen and uploads the rest one by one, with a toast per failure and
 * one for the batch. If the limit is unknown (`/config` loading or failed) nothing is filtered.
 */
export function useAttachmentUpload(entityType: AttachmentEntityType, vehicleId: string) {
  const { t } = useTranslation();
  const { data: config } = useQuery(clientConfigQuery);
  const upload = useUploadAttachment(entityType, vehicleId);
  const maxUploadMb = config?.maxUploadMb;

  const acceptFiles = (files: File[]) =>
    files.filter((file) => {
      if (maxUploadMb === undefined || !exceedsUploadLimit(file, maxUploadMb)) return true;
      toast.error(t('attachments.errors.size', { name: file.name, max: maxUploadMb }));
      return false;
    });

  /** Never throws: every failure has already been reported with a toast. */
  const uploadFiles = async (entityId: string, files: File[]) => {
    const { uploaded, failures } = await uploadSequentially(files, (file) =>
      upload.mutateAsync({ entityId, file }),
    );
    for (const { file, error } of failures) {
      toast.error(t(uploadErrorKey(error, maxUploadMb), { name: file.name, max: maxUploadMb }));
    }
    if (uploaded > 0) toast.success(t(`${ATTACHMENT_TEXTS[entityType]}.uploaded`, { count: uploaded }));
    return { uploaded, failed: failures.length };
  };

  return { maxUploadMb, acceptFiles, uploadFiles };
}
