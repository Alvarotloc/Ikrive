import type { DocumentStatus, Vehicle, VehicleDocument } from '@ikrive/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Paperclip, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { badgeListClassName, badgeListRowClassName } from '@/components/ui/badge-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { useRestoredCapture } from '@/features/mobile/camera-restore';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AddDocumentToCalendar } from './add-to-calendar';
import { DocumentAttachmentsDialog } from './document-attachments';
import { DocumentFormDialog, type RestoredDocumentDraft } from './document-form';
import { documentsQuery, useDeleteDocument } from './queries';
import { type RenewableDocument, RenewDocumentDialog, type RestoredRenewal } from './renew-form';

type SectionVehicle = Pick<Vehicle, 'id' | 'status' | 'name' | 'make' | 'model'>;

const isRenewable = (document: VehicleDocument): document is VehicleDocument & RenewableDocument =>
  document.expiryDate !== null;

/**
 * Documents of a vehicle, in the order of the API (soonest expiry first): create, edit, renew, files,
 * calendar and delete. A camera photo recovered after Android killed the app (`camera-restore`) reopens the
 * files of its document, or the create or renewal form as it was, with the photo.
 */
export function DocumentsSection({ vehicle }: { vehicle: SectionVehicle }) {
  const { t } = useTranslation();
  const { data: documents } = useSuspenseQuery(documentsQuery(vehicle.id));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleDocument>();
  // The document stays set after closing so the dialog can animate out.
  const [renewing, setRenewing] = useState<RenewableDocument>();
  const [renewOpen, setRenewOpen] = useState(false);
  const [attachmentsFor, setAttachmentsFor] = useState<VehicleDocument>();
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  // A recovered camera photo, until its dialog closes.
  const [restoredDraft, setRestoredDraft] = useState<RestoredDocumentDraft>();
  const [restoredRenewal, setRestoredRenewal] = useState<RestoredRenewal>();
  const [restoredFile, setRestoredFile] = useState<File>();

  const openForm = (document?: VehicleDocument, restored?: RestoredDocumentDraft) => {
    setEditing(document);
    setRestoredDraft(restored);
    setFormOpen(true);
  };
  const openRenewal = (document: RenewableDocument, restored?: RestoredRenewal) => {
    setRenewing(document);
    setRestoredRenewal(restored);
    setRenewOpen(true);
  };
  const openAttachments = (document: VehicleDocument, restored?: File) => {
    setAttachmentsFor(document);
    setRestoredFile(restored);
    setAttachmentsOpen(true);
  };

  useRestoredCapture(
    (target) =>
      target.vehicleId === vehicle.id &&
      (target.kind === 'document-draft' ||
        ((target.kind === 'document' || target.kind === 'document-renewal') &&
          documents.some((document) => document.id === target.documentId))),
    ({ target, file }) => {
      if (target.kind === 'document-draft') {
        openForm(undefined, { draft: target.draft, file, lostFiles: target.pendingCount > 0 });
      } else if (target.kind === 'document' || target.kind === 'document-renewal') {
        const document = documents.find((candidate) => candidate.id === target.documentId);
        if (!document) return;
        if (target.kind === 'document') openAttachments(document, file);
        else if (isRenewable(document)) {
          const { expiryDate, expense, pendingCount } = target;
          openRenewal(document, { expiryDate, expense, file, lostFiles: pendingCount > 0 });
        }
      }
    },
  );

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>{t('documents.title')}</CardTitle>
        {vehicle.status === 'active' && (
          <Button variant="accent" size="sm" onClick={() => openForm()}>
            <Plus aria-hidden />
            {t('documents.add')}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {documents.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t('documents.empty')}</p>
        ) : (
          <ol className={cn('divide-y', badgeListClassName)}>
            {documents.map((document) => (
              <DocumentRow
                key={document.id}
                vehicle={vehicle}
                document={document}
                onRenew={isRenewable(document) ? () => openRenewal(document) : undefined}
                onAttachments={() => openAttachments(document)}
                onEdit={() => openForm(document)}
              />
            ))}
          </ol>
        )}
      </CardContent>
      <DocumentFormDialog
        vehicleId={vehicle.id}
        document={editing}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setRestoredDraft(undefined);
        }}
        restored={restoredDraft}
      />
      {renewing && (
        <RenewDocumentDialog
          vehicleId={vehicle.id}
          document={renewing}
          open={renewOpen}
          onOpenChange={(open) => {
            setRenewOpen(open);
            if (!open) setRestoredRenewal(undefined);
          }}
          restored={restoredRenewal}
        />
      )}
      {attachmentsFor && (
        <DocumentAttachmentsDialog
          vehicleId={vehicle.id}
          document={attachmentsFor}
          open={attachmentsOpen}
          onOpenChange={(open) => {
            setAttachmentsOpen(open);
            if (!open) setRestoredFile(undefined);
          }}
          restoredFile={restoredFile}
        />
      )}
    </Card>
  );
}

const STATUS_VARIANT = {
  valid: 'status',
  expiring: 'warning',
  expired: 'danger',
} as const satisfies Record<DocumentStatus, string>;

function DocumentRow({
  vehicle,
  document,
  onRenew,
  onAttachments,
  onEdit,
}: {
  vehicle: SectionVehicle;
  document: VehicleDocument;
  /** Absent for a document that does not expire. */
  onRenew: (() => void) | undefined;
  /** Opens the document's files. */
  onAttachments: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { title, status, expiryDate } = document;
  const expiry =
    expiryDate === null
      ? t('documents.noExpiry')
      : t(status === 'expired' ? 'documents.expiredOn' : 'documents.expiresOn', {
          date: format.date(expiryDate),
        });

  // On phones: badges, text and actions, each on its own line (five actions do not fit next to the badges).
  return (
    <li
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-3',
        badgeListRowClassName,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-start">
        <Badge variant={STATUS_VARIANT[status]}>{t(`documents.status.${status}`)}</Badge>
        <Badge variant="stamp" className="justify-center uppercase">
          {t(`documents.types.${document.type}`)}
        </Badge>
      </div>
      <div className="min-w-0">
        <strong className="block font-semibold break-words">{title}</strong>
        <span className="text-sm break-words text-muted-foreground">{expiry}</span>
      </div>
      <div className="-ml-2.5 flex sm:ml-0 sm:justify-end">
        {onRenew && (
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={onRenew}
            aria-label={t('documents.renewLabel', { title })}
          >
            <RefreshCw aria-hidden />
          </Button>
        )}
        <AddDocumentToCalendar document={document} vehicle={vehicle} />
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          onClick={onAttachments}
          aria-label={t('documents.attachments.open', { title })}
        >
          <Paperclip aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          onClick={onEdit}
          aria-label={t('documents.editLabel', { title })}
        >
          <Pencil aria-hidden />
        </Button>
        <DeleteDocumentDialog vehicleId={vehicle.id} document={document} />
      </div>
    </li>
  );
}

function DeleteDocumentDialog({ vehicleId, document }: { vehicleId: string; document: VehicleDocument }) {
  const { t } = useTranslation();
  const remove = useDeleteDocument(vehicleId);
  const { title } = document;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 text-destructive hover:text-destructive"
          aria-label={t('documents.deleteLabel', { title })}
        >
          <Trash2 aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{t('documents.deleteTitle', { title })}</AlertDialogTitle>
        <AlertDialogDescription>{t('documents.deleteDescription')}</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="ghost">{t('common.cancel')}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button
              variant="destructive"
              onClick={async () => {
                try {
                  await remove.mutateAsync(document.id);
                  toast.success(t('documents.deleted'));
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
