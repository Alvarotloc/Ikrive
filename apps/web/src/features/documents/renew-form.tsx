import { zodResolver } from '@hookform/resolvers/zod';
import type { VehicleDocument } from '@ikrive/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PendingFiles, usePendingFiles } from '@/features/attachments/pending-files';
import { useAttachmentUpload } from '@/features/attachments/use-attachment-upload';
import { useFormat } from '@/lib/format';
import { type RenewFormInput, type RenewFormValues, renewFormSchema } from './form';
import { useUpdateDocument } from './queries';

/** A document with an expiry date: the others cannot be renewed. */
export type RenewableDocument = Pick<VehicleDocument, 'id' | 'title'> & { expiryDate: string };

interface RenewDocumentDialogProps {
  vehicleId: string;
  document: RenewableDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The form as it was when Android killed the app with the camera open, and its photo. */
  restored?: RestoredRenewal;
}

/** A renewal recovered with its camera photo (`camera-restore`). */
export interface RestoredRenewal {
  expiryDate: string;
  /** The photo, added as a pending file. */
  file: File;
  /** Other files had been chosen: they lived only in memory and are gone. */
  lostFiles: boolean;
}

/** Renews a document: its new expiry date and, optionally, new files. The previous files stay. */
export function RenewDocumentDialog({
  vehicleId,
  document,
  open,
  onOpenChange,
  restored,
}: RenewDocumentDialogProps) {
  const { t } = useTranslation();
  // While saving and uploading, Escape, outside clicks and Cancel are ignored, as in the document form.
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !busy) && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <div className="grid min-w-0 gap-1">
          <DialogTitle>{t('documents.renew')}</DialogTitle>
          <DialogDescription>{document.title}</DialogDescription>
        </div>
        {/* Mounted only while open, so every opening starts from fresh values. */}
        <RenewForm
          vehicleId={vehicleId}
          document={document}
          restored={restored}
          onBusyChange={setBusy}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function RenewForm({
  vehicleId,
  document,
  restored,
  onBusyChange,
  onDone,
}: {
  vehicleId: string;
  document: RenewableDocument;
  restored: RestoredRenewal | undefined;
  onBusyChange: (busy: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const update = useUpdateDocument(vehicleId);
  const { maxUploadMb, acceptFiles, uploadFiles } = useAttachmentUpload('document', vehicleId);
  /** The new files, uploaded once the document is renewed. */
  const files = usePendingFiles(
    acceptFiles,
    restored && {
      file: restored.file,
      lost: restored.lostFiles,
      lostMessage: t('documents.attachments.lostFiles'),
    },
  );
  const [uploading, setUploading] = useState(false);
  const form = useForm<RenewFormInput, unknown, RenewFormValues>({
    resolver: zodResolver(renewFormSchema(document.expiryDate)),
    defaultValues: { expiryDate: restored?.expiryDate ?? '' },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => onBusyChange(isSubmitting), [isSubmitting, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);

  const onSubmit = form.handleSubmit(async ({ expiryDate }) => {
    try {
      await update.mutateAsync({ documentId: document.id, changes: { expiryDate } });
    } catch {
      // Nothing is uploaded when the document could not be renewed.
      form.setError('root', { message: t('common.error') });
      return;
    }
    toast.success(t('documents.renewed'));
    if (files.pending.length > 0) {
      setUploading(true);
      const { failed } = await uploadFiles(
        document.id,
        files.pending.map(({ file }) => file),
      );
      if (failed > 0) toast(t('documents.attachments.retryHint'));
    }
    // Always close: the document is already renewed.
    onDone();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-5" noValidate>
      <p className="text-sm">{t('documents.currentExpiry', { date: format.date(document.expiryDate) })}</p>
      <FormField
        id="renewal-expiryDate"
        label={t('documents.fields.newExpiryDate')}
        error={errors.expiryDate?.message}
      >
        <Input
          type="date"
          id="renewal-expiryDate"
          aria-invalid={Boolean(errors.expiryDate)}
          {...form.register('expiryDate')}
        />
      </FormField>
      <PendingFiles
        entityType="document"
        {...files}
        maxUploadMb={maxUploadMb}
        disabled={isSubmitting}
        restoreTarget={() => ({
          kind: 'document-renewal',
          vehicleId,
          documentId: document.id,
          expiryDate: form.getValues('expiryDate'),
          pendingCount: files.pending.length,
        })}
      />
      {errors.root && (
        <p className="text-sm text-destructive" role="alert">
          {errors.root.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {t('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isSubmitting}>
          {uploading ? t('documents.attachments.uploadingFiles') : t('common.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
