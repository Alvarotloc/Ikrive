import { type MaintenanceSchedule, scheduleCalendarEvent, type Vehicle } from '@ikrive/shared';
import { CalendarPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CalendarEventMenu } from '@/features/calendar/calendar-event-menu';
import { useEventContext } from '@/features/calendar/use-event-context';
import { vehicleTitle } from '@/features/vehicles/display';
import { useFormat } from '@/lib/format';

interface AddToCalendarMenuProps {
  schedule: MaintenanceSchedule;
  vehicle: Pick<Vehicle, 'id' | 'name' | 'make' | 'model'>;
}

/**
 * «Add to calendar» for one schedule. Without a next due date the button stays pressable (a real
 * `disabled` shows nothing on phones) and explains why.
 */
export function AddToCalendarMenu({ schedule, vehicle }: AddToCalendarMenuProps) {
  const { t } = useTranslation();
  const { distanceUnit } = useFormat();
  const context = useEventContext();
  const label = t('schedules.calendar.label', { title: schedule.title });
  const event = scheduleCalendarEvent({
    schedule,
    vehicle: { id: vehicle.id, name: vehicleTitle(vehicle) },
    ...context,
    distanceUnit,
  });

  if (event) return <CalendarEventMenu event={event} label={label} />;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="size-9 opacity-50" aria-label={label} aria-disabled>
          <CalendarPlus aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={label} className="p-4 text-sm leading-relaxed">
        {t('schedules.calendar.noDate')}
      </PopoverContent>
    </Popover>
  );
}
