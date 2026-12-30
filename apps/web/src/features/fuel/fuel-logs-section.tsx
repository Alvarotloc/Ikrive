import type { FuelLog, Vehicle } from '@ikrive/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pager } from '@/components/pager';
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
import { useFormat } from '@/lib/format';
import { usePage } from '@/lib/use-page';
import { cn } from '@/lib/utils';
import { chargeContext, hasEnergyChoice, sortFuelLogs } from './fuel';
import { FuelLogFormDialog } from './fuel-log-form';
import { fuelLogsQuery, useDeleteFuelLog } from './queries';
import { useFuelFormat } from './use-fuel-format';

type FuelVehicle = Pick<Vehicle, 'id' | 'status' | 'fuelType' | 'odometer'>;

/** Refuels of a vehicle, newest first and 20 per page: create, edit and delete. */
export function FuelLogsSection({ vehicle }: { vehicle: FuelVehicle }) {
  const { t } = useTranslation();
  const { data: logs } = useSuspenseQuery(fuelLogsQuery(vehicle.id));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FuelLog>();
  const sorted = useMemo(() => sortFuelLogs(logs), [logs]);
  const page = usePage(sorted);
  const start = useRef<HTMLDivElement>(null);

  const openForm = (log?: FuelLog) => {
    setEditing(log);
    setFormOpen(true);
  };

  return (
    <Card>
      <CardHeader
        ref={start}
        className="scroll-mt-16 flex-row flex-wrap items-center justify-between gap-3 md:scroll-mt-0"
      >
        <CardTitle>{t('fuel.title')}</CardTitle>
        {vehicle.status === 'active' && (
          <Button variant="accent" size="sm" onClick={() => openForm()}>
            <Plus aria-hidden />
            {t('fuel.add')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {logs.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t('fuel.empty')}</p>
        ) : (
          <>
            <ol className={cn('divide-y', badgeListClassName)}>
              {page.items.map((log) => (
                <FuelLogRow key={log.id} vehicle={vehicle} log={log} onEdit={() => openForm(log)} />
              ))}
            </ol>
            <Pager label={t('fuel.pagesLabel')} {...page} onPageChange={page.setPage} scrollTarget={start} />
          </>
        )}
      </CardContent>
      <FuelLogFormDialog vehicle={vehicle} log={editing} open={formOpen} onOpenChange={setFormOpen} />
    </Card>
  );
}

function FuelLogRow({ vehicle, log, onEdit }: { vehicle: FuelVehicle; log: FuelLog; onEdit: () => void }) {
  const { t } = useTranslation();
  const format = useFormat();
  const fuel = useFuelFormat(log.energy);
  const context = chargeContext(vehicle.fuelType, log.energy);
  const date = format.date(log.date);
  const details = [
    ...(hasEnergyChoice(vehicle.fuelType) ? [t(`fuel.energies.${log.energy}`)] : []),
    date,
    format.distance(log.odometer),
    fuel.pricePerUnit(log.pricePerUnit),
  ];

  // On phones the badge and the actions share the first line, so the text below keeps the full width.
  return (
    <li
      className={cn('grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-3', badgeListRowClassName)}
    >
      <Badge
        variant="stamp"
        className="col-start-1 row-start-1 min-w-20 justify-center justify-self-start uppercase sm:justify-self-auto"
      >
        {log.fullTank ? t('fuel.fullTank', { context }) : t('fuel.partial')}
      </Badge>
      <div className="col-span-2 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        <strong className="block font-semibold break-words">
          {format.money(log.totalPrice)} · {fuel.quantity(log.quantity)}
        </strong>
        <span className="text-sm break-words text-muted-foreground">{details.join(' · ')}</span>
      </div>
      <div className="col-start-2 row-start-1 flex sm:col-start-3">
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          onClick={onEdit}
          aria-label={t('fuel.editLabel', { context, date })}
        >
          <Pencil aria-hidden />
        </Button>
        <DeleteFuelLogDialog vehicle={vehicle} log={log} date={date} />
      </div>
    </li>
  );
}

function DeleteFuelLogDialog({ vehicle, log, date }: { vehicle: FuelVehicle; log: FuelLog; date: string }) {
  const { t } = useTranslation();
  const remove = useDeleteFuelLog(vehicle.id);
  const context = chargeContext(vehicle.fuelType, log.energy);

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 text-destructive hover:text-destructive"
          aria-label={t('fuel.deleteLabel', { context, date })}
        >
          <Trash2 aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{t('fuel.deleteTitle', { context, date })}</AlertDialogTitle>
        <AlertDialogDescription>{t('fuel.deleteDescription', { context })}</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="ghost">{t('common.cancel')}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button
              variant="destructive"
              onClick={async () => {
                try {
                  await remove.mutateAsync(log.id);
                  toast.success(t('fuel.deleted', { context }));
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
