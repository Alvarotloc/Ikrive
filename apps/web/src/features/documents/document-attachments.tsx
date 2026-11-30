import type { VehicleDocument } from '@ikrive/shared';
import { AttachmentsDialog } from '@/features/attachments/attachments-dialog';

interface DocumentAttachmentsDialogProps {
  vehicleId: string;
  document: Pick<VehicleDocument, 'id' | 'title'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A camera photo recovered after Android killed the app (`camera-restore`): uploaded when it opens. */
  restoredFile?: File;
}

/** Files of a document: list, upload and delete. */
export function DocumentAttachmentsDialog({
  vehicleId,
  document,
  ...dialog
}: DocumentAttachmentsDialogProps) {
  return (
    <AttachmentsDialog
      parent={{ entityType: 'document', vehicleId, entityId: document.id }}
      title={document.title}
      restoreTarget={() => ({ kind: 'document', vehicleId, documentId: document.id })}
      {...dialog}
    />
  );
}
