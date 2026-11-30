import type { AttachmentEntityType } from '@ikrive/shared';
import { FileText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { CaptureTarget } from '@/features/mobile/camera-restore';
import { AttachmentPicker } from './attachment-picker';
import { ATTACHMENT_TEXTS } from './attachments';

/** A file chosen in a form, uploaded once what it belongs to is saved. */
export interface PendingFile {
  key: number;
  file: File;
}

/** The camera photo of a form recovered after Android killed the app (`camera-restore`). */
export interface RestoredPendingFile {
  file: File;
  /** Other files had been chosen: they lived only in memory and are gone. */
  lost: boolean;
  /** The warning shown when `lost`. */
  lostMessage: string;
}

/** The files chosen in a form before saving it. The same file may be chosen twice. */
export function usePendingFiles(acceptFiles: (files: File[]) => File[], restored?: RestoredPendingFile) {
  const [pending, setPending] = useState<PendingFile[]>([]);
  const nextKey = useRef(0);

  const add = (files: File[]) => {
    const chosen = acceptFiles(files).map((file) => ({ key: nextKey.current++, file }));
    setPending((current) => [...current, ...chosen]);
  };
  const remove = (key: number) => setPending((current) => current.filter((chosen) => chosen.key !== key));

  // The recovered photo becomes a pending file, once (StrictMode runs effects twice). Nothing is saved
  // until «Save».
  const restoredFile = useRef<File>(undefined);
  useEffect(() => {
    if (!restored || restoredFile.current === restored.file) return;
    restoredFile.current = restored.file;
    add([restored.file]);
    if (restored.lost) toast(restored.lostMessage);
  });

  return { pending, add, remove };
}

interface PendingFilesProps {
  entityType: AttachmentEntityType;
  pending: PendingFile[];
  add: (files: File[]) => void;
  remove: (key: number) => void;
  maxUploadMb?: number;
  disabled: boolean;
  /** Where a photo taken with «Take photo» goes, should Android kill the app with the camera open. */
  restoreTarget: () => CaptureTarget;
}

/** The files of a form: the picker and the list of chosen ones, each with its «Remove» button. */
export function PendingFiles({
  entityType,
  pending,
  add,
  remove,
  maxUploadMb,
  disabled,
  restoreTarget,
}: PendingFilesProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm leading-none font-semibold">
        {t(`${ATTACHMENT_TEXTS[entityType]}.sectionTitle`)}
      </legend>
      <AttachmentPicker
        entityType={entityType}
        context="create"
        maxUploadMb={maxUploadMb}
        disabled={disabled}
        onFiles={add}
        restoreTarget={restoreTarget}
      />
      {pending.length > 0 && (
        <ul className="grid gap-1">
          {pending.map(({ key, file }) => (
            <li key={key} className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-1">
              <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>
                {file.name}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 shrink-0"
                disabled={disabled}
                aria-label={t('attachments.remove', { name: file.name })}
                onClick={() => remove(key)}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
