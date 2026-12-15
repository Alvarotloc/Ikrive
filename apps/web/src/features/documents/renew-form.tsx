import { zodResolver } from '@hookform/resolvers/zod';
import { DEFAULT_USER_SETTINGS, EXPENSE_CATEGORIES, type VehicleDocument } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
import { Select } from '@/components/ui/select';
import { PendingFiles, usePendingFiles } from '@/features/attachments/pending-files';
import { useAttachmentUpload } from '@/features/attachments/use-attachment-upload';
import { useCreateExpense } from '@/features/expenses/queries';
import { RecurrenceFields } from '@/features/expenses/recurrence-fields';
import { settingsQuery } from '@/features/settings/queries';
import { useFormat } from '@/lib/format';
import {
  type RenewExpenseDraft,
  type RenewFormInput,
  type RenewFormValues,
  renewDefaults,
  renewFormSchema,
} from './form';
import { useUpdateDocument } from './queries';

/** A document with an expiry date: the others cannot be renewed. Its type proposes the expense category. */
export type RenewableDocument = Pick<VehicleDocument, 'id' | 'title' | 'type'> & { expiryDate: string };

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
  /** The renewal expense as typed; absent in a capture saved by a version without it (blank cost). */
  expense?: RenewExpenseDraft | undefined;
  /** The photo, added as a pending file. */
  file: File;
  /** Other files had been chosen: they lived only in memory and are gone. */
  lostFiles: boolean;
}

/**
 * Renews a document: its new expiry date and, optionally, its cost as an expense (created after renewing) and
 * new files. The previous files stay.
 */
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
  const { data: settings = DEFAULT_USER_SETTINGS } = useQuery(settingsQuery);
  const update = useUpdateDocument(vehicleId);
  const createExpense = useCreateExpense(vehicleId);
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
    defaultValues: renewDefaults(document, restored),
  });
  const { errors, isSubmitting } = form.formState;
  const [cost, recurring] = useWatch({ control: form.control, name: ['cost', 'recurring'] });
  // The expense fields show only while the cost has text: a blank cost renews as before.
  const withExpense = cost.trim() !== '';

  useEffect(() => onBusyChange(isSubmitting), [isSubmitting, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);

  // Every field (the expense too) is valid before the first call.
  const onSubmit = form.handleSubmit(async ({ expiryDate, expense }) => {
    try {
      await update.mutateAsync({ documentId: document.id, changes: { expiryDate } });
    } catch {
      // Neither the expense is created nor anything uploaded when the document could not be renewed.
      form.setError('root', { message: t('common.error') });
      return;
    }
    let expenseCreated = false;
    if (expense) {
      try {
        await createExpense.mutateAsync(expense);
        expenseCreated = true;
      } catch {
        // The renewal stays: the expense can be added by hand from «Other expenses».
        toast.error(t('documents.renewal.expenseFailed'));
      }
    }
    toast.success(t(expenseCreated ? 'documents.renewedWithExpense' : 'documents.renewed'));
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
      <FormField
        id="renewal-cost"
        label={t('documents.fields.renewalCost', { currency: settings.currency })}
        error={errors.cost?.message}
      >
        <Input
          id="renewal-cost"
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={Boolean(errors.cost)}
          {...form.register('cost')}
        />
      </FormField>
      {withExpense && (
        <>
          <FormField
            id="renewal-category"
            label={t('expenses.fields.category')}
            error={errors.category?.message}
          >
            <Select
              id="renewal-category"
              aria-invalid={Boolean(errors.category)}
              {...form.register('category')}
            >
              {EXPENSE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t(`expenses.categories.${category}`)}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField id="renewal-title" label={t('expenses.fields.title')} error={errors.title?.message}>
            <Input
              id="renewal-title"
              autoComplete="off"
              aria-invalid={Boolean(errors.title)}
              {...form.register('title')}
            />
          </FormField>
          <RecurrenceFields
            idPrefix="renewal"
            recurring={recurring}
            checkbox={form.register('recurring')}
            months={{
              registration: form.register('recurrenceMonths'),
              error: errors.recurrenceMonths?.message,
            }}
          />
          <p className="text-sm text-muted-foreground">{t('documents.renewal.expenseHint')}</p>
        </>
      )}
      <PendingFiles
        entityType="document"
        {...files}
        maxUploadMb={maxUploadMb}
        disabled={isSubmitting}
        restoreTarget={() => ({
          kind: 'document-renewal',
          vehicleId,
          documentId: document.id,
          ...expenseDraft(form.getValues()),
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

/** The expiry date and the expense fields as typed, for a camera recovery. */
function expenseDraft({ expiryDate, cost, category, title, recurring, recurrenceMonths }: RenewFormInput): {
  expiryDate: string;
  expense: RenewExpenseDraft;
} {
  return { expiryDate, expense: { cost, category, title, recurring, recurrenceMonths } };
}
