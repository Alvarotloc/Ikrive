import type { Attachment } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiImage } from '@/components/api-image';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import type { CaptureTarget } from '@/features/mobile/camera-restore';
import { filesViaDataSource, openApiFile, saveApiFile } from '@/lib/api-files';
import { isNativeApp } from '@/lib/platform';
import { AttachmentPicker } from './attachment-picker';
import { AttachmentViewer } from './attachment-viewer';
import { ATTACHMENT_TEXTS, inlineUrl } from './attachments';
import { type AttachmentParent, attachmentsQuery, useDeleteAttachment } from './queries';
import { useAttachmentUpload } from './use-attachment-upload';

interface AttachmentsDialogProps {
  parent: AttachmentParent;
  /** Title of the owner (record, document), under the dialog's own title. */
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A camera photo recovered after Android killed the app (`camera-restore`): uploaded when it opens. */
  restoredFile?: File;
  /** Where a photo taken with «Take photo» goes, should Android kill the app with the camera open. */
  restoreTarget: () => CaptureTarget;
}

/** Attachments of a maintenance record or a document: list, upload and delete. */
export function AttachmentsDialog({
  parent,
  title,
  open,
  onOpenChange,
  restoredFile,
  restoreTarget,
}: AttachmentsDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <div className="grid gap-1">
          <DialogTitle>{t(`${ATTACHMENT_TEXTS[parent.entityType]}.title`)}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </div>
        {/* Mounted only while open, so the queries run when the dialog opens. */}
        <Attachments parent={parent} restoredFile={restoredFile} restoreTarget={restoreTarget} />
      </DialogContent>
    </Dialog>
  );
}

function Attachments({
  parent,
  restoredFile,
  restoreTarget,
}: {
  parent: AttachmentParent;
  restoredFile: File | undefined;
  restoreTarget: () => CaptureTarget;
}) {
  const { t } = useTranslation();
  const { data: attachments, isPending, isError } = useQuery(attachmentsQuery(parent));
  const { maxUploadMb, acceptFiles, uploadFiles } = useAttachmentUpload(parent.entityType, parent.vehicleId);
  // Local state rather than the mutation's `isPending`, which flickers between the files of a batch.
  const [uploading, setUploading] = useState(false);
  // One viewer for the whole list.
  const [viewing, setViewing] = useState<Attachment | null>(null);

  const onFiles = async (files: File[]) => {
    const accepted = acceptFiles(files);
    if (accepted.length === 0) return;
    setUploading(true);
    try {
      await uploadFiles(parent.entityId, accepted);
    } finally {
      setUploading(false);
    }
  };

  // The recovered photo goes through the same upload as one just taken, once (StrictMode runs effects twice).
  const restored = useRef<File>(undefined);
  useEffect(() => {
    if (!restoredFile || restored.current === restoredFile) return;
    restored.current = restoredFile;
    void onFiles([restoredFile]);
  });

  return (
    <div className="grid gap-5">
      <AttachmentPicker
        entityType={parent.entityType}
        context="dialog"
        maxUploadMb={maxUploadMb}
        disabled={uploading}
        busy={uploading}
        onFiles={onFiles}
        restoreTarget={restoreTarget}
      />
      {isPending ? (
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : isError ? (
        <p className="text-sm text-destructive" role="alert">
          {t('common.error')}
        </p>
      ) : attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t(`${ATTACHMENT_TEXTS[parent.entityType]}.empty`)}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {attachments.map((attachment) => (
            <AttachmentCard key={attachment.id} parent={parent} attachment={attachment} onView={setViewing} />
          ))}
        </ul>
      )}
      <AttachmentViewer attachment={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

const cardActionClassName =
  'grid w-full min-w-0 gap-2 p-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function AttachmentCard({
  parent,
  attachment,
  onView,
}: {
  parent: AttachmentParent;
  attachment: Attachment;
  onView: (attachment: Attachment) => void;
}) {
  const { t } = useTranslation();
  const name = attachment.originalName;
  // Server mode has no cookie and local mode no server: the PDF and the download go through the
  // `DataSource` (`api-files`).
  const viaDataSource = filesViaDataSource();
  const fileAction = (action: () => Promise<void>) => async () => {
    try {
      await action();
    } catch {
      toast.error(t('common.fileError'));
    }
  };
  const nameLabel = (
    <span className="truncate text-sm" title={name}>
      {name}
    </span>
  );
  const pdfIcon = (
    <span className="grid aspect-square w-full place-items-center rounded-md bg-muted text-muted-foreground">
      <FileText aria-hidden className="size-10" />
    </span>
  );
  // The app opens PDFs with the system viewer (`native-files.ts`), not in a new tab.
  const openPdfLabel = isNativeApp()
    ? t('attachments.openPdfNative', { name })
    : t('attachments.openPdf', { name });
  const downloadLabel = t('attachments.downloadLabel', { name });
  const downloadClassName = 'absolute top-3 left-3 size-9 bg-card/90 text-foreground shadow-sm hover:bg-card';

  return (
    <li className="relative min-w-0 overflow-hidden rounded-lg border bg-card">
      {attachment.thumbnailUrl ? (
        // Images open in the in-app viewer.
        <button
          type="button"
          onClick={() => onView(attachment)}
          aria-label={t('attachments.view', { name })}
          className={cardActionClassName}
        >
          <ApiImage
            src={attachment.thumbnailUrl}
            alt={name}
            loading="lazy"
            className="aspect-square w-full rounded-md bg-muted object-cover"
          />
          {nameLabel}
        </button>
      ) : viaDataSource ? (
        <button
          type="button"
          onClick={fileAction(() => openApiFile(inlineUrl(attachment.url), name))}
          aria-label={openPdfLabel}
          className={cardActionClassName}
        >
          {pdfIcon}
          {nameLabel}
        </button>
      ) : (
        // PDFs open in a new tab with the browser's viewer (`?inline=1`), without a `window.opener`.
        <a
          href={inlineUrl(attachment.url)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={openPdfLabel}
          className={cardActionClassName}
        >
          {pdfIcon}
          {nameLabel}
        </a>
      )}
      {viaDataSource ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={downloadClassName}
          aria-label={downloadLabel}
          onClick={fileAction(() => saveApiFile(attachment.url, name))}
        >
          <Download aria-hidden />
        </Button>
      ) : (
        <Button asChild variant="ghost" size="icon" className={downloadClassName}>
          <a href={attachment.url} download aria-label={downloadLabel}>
            <Download aria-hidden />
          </a>
        </Button>
      )}
      <DeleteAttachmentDialog parent={parent} attachment={attachment} />
    </li>
  );
}

function DeleteAttachmentDialog({
  parent,
  attachment,
}: {
  parent: AttachmentParent;
  attachment: Attachment;
}) {
  const { t } = useTranslation();
  const remove = useDeleteAttachment(parent);
  const texts = ATTACHMENT_TEXTS[parent.entityType];
  const name = attachment.originalName;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-3 right-3 size-9 bg-card/90 text-destructive shadow-sm hover:bg-card hover:text-destructive"
          aria-label={t('attachments.deleteLabel', { name })}
        >
          <Trash2 aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{t('attachments.deleteTitle', { name })}</AlertDialogTitle>
        <AlertDialogDescription>{t(`${texts}.deleteDescription`)}</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="ghost">{t('common.cancel')}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button
              variant="destructive"
              onClick={async () => {
                try {
                  await remove.mutateAsync(attachment.id);
                  toast.success(t(`${texts}.deleted`));
                } catch {
                  toast.error(t('common.error'));
                }
              }}
            >
              {t('common.delete')}
            </Button>
          </AlertDialogAction>
        </DialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
