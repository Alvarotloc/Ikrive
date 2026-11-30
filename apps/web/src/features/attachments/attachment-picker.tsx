import type { AttachmentEntityType } from '@ikrive/shared';
import { Paperclip, Upload } from 'lucide-react';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CameraCaptureButton } from '@/components/camera-capture-button';
import { Button } from '@/components/ui/button';
import type { CaptureTarget } from '@/features/mobile/camera-restore';
import { useCanCapture } from '@/lib/use-can-capture';
import { ATTACHMENT_ACCEPT, ATTACHMENT_TEXTS } from './attachments';

interface AttachmentPickerProps {
  /** Who owns the files: it names the buttons. */
  entityType: AttachmentEntityType;
  /** `dialog`: "Upload …" in the attachments dialog; `create`: "Add …" in a form, uploaded on save. */
  context: 'dialog' | 'create';
  /** Shown in the help line; omit it while the limit is unknown. */
  maxUploadMb?: number;
  disabled?: boolean;
  /** An upload is in flight: the button says so. */
  busy?: boolean;
  onFiles: (files: File[]) => void;
  /** Where a photo taken with «Take photo» goes, should Android kill the app with the camera open. */
  restoreTarget?: () => CaptureTarget;
}

/**
 * Hidden multiple file input driven by a button, with the accepted types and the size limit below. On a
 * touch device «Take photo» sits next to it; the photo goes through the same `onFiles`, so the same limits,
 * upload and errors apply.
 */
export function AttachmentPicker({
  entityType,
  context,
  maxUploadMb,
  disabled,
  busy,
  onFiles,
  restoreTarget,
}: AttachmentPickerProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const inDialog = context === 'dialog';
  const texts = ATTACHMENT_TEXTS[entityType];
  const label = inDialog ? t(`${texts}.upload`) : t(`${texts}.add`);
  const canCapture = useCanCapture();

  return (
    <div className="grid justify-items-start gap-1.5">
      <input
        ref={input}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={t(`${texts}.fileInput`)}
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // Cleared so choosing the same file again fires `change` again.
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={inDialog ? 'accent' : 'outline'}
          disabled={disabled}
          aria-describedby={maxUploadMb === undefined ? undefined : helpId}
          onClick={() => input.current?.click()}
        >
          {inDialog ? <Upload aria-hidden /> : <Paperclip aria-hidden />}
          {busy ? t('attachments.uploading') : label}
        </Button>
        {canCapture && (
          <CameraCaptureButton
            inputLabel={t('camera.input')}
            size="sm"
            variant="outline"
            disabled={disabled}
            onFile={(file) => onFiles([file])}
            restoreTarget={restoreTarget}
          />
        )}
      </div>
      {maxUploadMb !== undefined && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {t('attachments.help', { max: maxUploadMb })}
        </p>
      )}
    </div>
  );
}
