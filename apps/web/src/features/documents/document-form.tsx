import { zodResolver } from '@hookform/resolvers/zod';
import { DOCUMENT_TYPES, type VehicleDocument } from '@ikrive/shared';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PendingFiles, usePendingFiles } from '@/features/attachments/pending-files';
import { useAttachmentUpload } from '@/features/attachments/use-attachment-upload';
import { type DocumentFormInput, type DocumentFormValues, defaultsFrom, documentFormSchema } from './form';
import { useCreateDocument, useUpdateDocument } from './queries';

interface DocumentFormDialogProps {
  vehicleId: string;
  /** Document being edited; omit to create a new one. */
  document?: VehicleDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Creating only: the form as it was when Android killed the app with the camera open, and its photo. */
  restored?: RestoredDocumentDraft;
}

/** A create form recovered with its camera photo (`camera-restore`). */
export interface RestoredDocumentDraft {
  draft: DocumentFormInput;
  /** The photo, added as a pending file. */
  file: File;
  /** Other files had been chosen: they lived only in memory and are gone. */
  lostFiles: boolean;
}

/** Create or edit a document in a dialog. */
export function DocumentFormDialog({
  vehicleId,
  document,
  open,
  onOpenChange,
  restored,
}: DocumentFormDialogProps) {
  const { t } = useTranslation();
  // While saving (and uploading the files of a new document) Escape, outside clicks and Cancel are
  // ignored: closing would unmount the form and lose the toasts of the rest of the batch.
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !busy) && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" aria-describedby={undefined}>
        <DialogTitle>{document ? t('documents.edit') : t('documents.add')}</DialogTitle>
        {/* Mounted only while open, so every opening starts from fresh values. */}
        <DocumentForm
          vehicleId={vehicleId}
          document={document}
          restored={document ? undefined : restored}
          onBusyChange={setBusy}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function DocumentForm({
  vehicleId,
  document,
  restored,
  onBusyChange,
  onDone,
}: {
  vehicleId: string;
  document: VehicleDocument | undefined;
  restored: RestoredDocumentDraft | undefined;
  onBusyChange: (busy: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const create = useCreateDocument(vehicleId);
  const update = useUpdateDocument(vehicleId);
  const { maxUploadMb, acceptFiles, uploadFiles } = useAttachmentUpload('document', vehicleId);
  /** Files chosen while creating, uploaded once the document exists. */
  const files = usePendingFiles(
    acceptFiles,
    restored && {
      file: restored.file,
      lost: restored.lostFiles,
      lostMessage: t('documents.attachments.lostFiles'),
    },
  );
  const [uploading, setUploading] = useState(false);
  const form = useForm<DocumentFormInput, unknown, DocumentFormValues>({
    resolver: zodResolver(documentFormSchema),
    defaultValues: restored?.draft ?? defaultsFrom(document),
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => onBusyChange(isSubmitting), [isSubmitting, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);

  const field = (name: keyof DocumentFormInput) => ({
    id: `document-${name}`,
    label: t(`documents.fields.${name}`),
    error: errors[name]?.message,
  });
  const input = (name: keyof DocumentFormInput) => ({
    id: `document-${name}`,
    'aria-invalid': Boolean(errors[name]),
    ...form.register(name),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    let saved: VehicleDocument;
    try {
      saved = document
        ? await update.mutateAsync({ documentId: document.id, changes: values })
        : await create.mutateAsync(values);
    } catch {
      // Nothing is uploaded when the document could not be saved.
      form.setError('root', { message: t('common.error') });
      return;
    }
    toast.success(t(document ? 'documents.updated' : 'documents.created'));
    if (files.pending.length > 0) {
      setUploading(true);
      const { failed } = await uploadFiles(
        saved.id,
        files.pending.map(({ file }) => file),
      );
      if (failed > 0) toast(t('documents.attachments.retryHint'));
    }
    // Always close: the document exists, and staying open would invite saving it twice.
    onDone();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-5" noValidate>
      <FormField {...field('type')}>
        <Select {...input('type')}>
          {DOCUMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`documents.types.${type}`)}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField {...field('title')}>
        <Input autoComplete="off" {...input('title')} />
      </FormField>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <FormField {...field('expiryDate')}>
          <Input type="date" {...input('expiryDate')} />
        </FormField>
        <FormField {...field('warnDays')}>
          <Input inputMode="numeric" autoComplete="off" {...input('warnDays')} />
        </FormField>
      </div>
      <FormField {...field('notes')}>
        <Textarea {...input('notes')} />
      </FormField>
      {!document && (
        <PendingFiles
          entityType="document"
          {...files}
          maxUploadMb={maxUploadMb}
          disabled={isSubmitting}
          restoreTarget={() => ({
            kind: 'document-draft',
            vehicleId,
            draft: form.getValues(),
            pendingCount: files.pending.length,
          })}
        />
      )}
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
