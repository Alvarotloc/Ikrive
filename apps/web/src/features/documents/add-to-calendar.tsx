import { documentCalendarEvent, type Vehicle, type VehicleDocument } from '@ikrive/shared';
import { useTranslation } from 'react-i18next';
import { CalendarEventMenu } from '@/features/calendar/calendar-event-menu';
import { useEventContext } from '@/features/calendar/use-event-context';
import { vehicleTitle } from '@/features/vehicles/display';

interface AddDocumentToCalendarProps {
  document: VehicleDocument;
  vehicle: Pick<Vehicle, 'id' | 'name' | 'make' | 'model'>;
}

/** «Add to calendar» for the expiry date of one document; nothing if it does not expire. */
export function AddDocumentToCalendar({ document, vehicle }: AddDocumentToCalendarProps) {
  const { t } = useTranslation();
  const context = useEventContext();
  const event = documentCalendarEvent({
    document,
    vehicle: { id: vehicle.id, name: vehicleTitle(vehicle) },
    ...context,
  });
  if (!event) return null;
  return <CalendarEventMenu event={event} label={t('documents.calendarLabel', { title: document.title })} />;
}
