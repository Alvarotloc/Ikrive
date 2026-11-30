import type { MaintenanceRecord } from '@ikrive/shared';
import { AttachmentsDialog } from '@/features/attachments/attachments-dialog';

interface MaintenanceAttachmentsDialogProps {
  vehicleId: string;
  record: Pick<MaintenanceRecord, 'id' | 'title'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A camera photo recovered after Android killed the app (`camera-restore`): uploaded when it opens. */
  restoredFile?: File;
}

/** Invoices of a maintenance record: list, upload and delete. */
export function MaintenanceAttachmentsDialog({
  vehicleId,
  record,
  ...dialog
}: MaintenanceAttachmentsDialogProps) {
  return (
    <AttachmentsDialog
      parent={{ entityType: 'maintenance', vehicleId, entityId: record.id }}
      title={record.title}
      restoreTarget={() => ({ kind: 'invoice', vehicleId, recordId: record.id })}
      {...dialog}
    />
  );
}
