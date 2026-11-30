import { type CalendarEvent, googleCalendarUrl, outlookCalendarUrl, toICalendar } from '@ikrive/shared';
import { CalendarPlus, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { isNativeApp } from '@/lib/platform';
import { addToDeviceCalendar, downloadIcs } from './actions';

/** File name from the event title: lowercase ASCII words joined by dashes. */
const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ikrive';

interface CalendarEventMenuProps {
  event: CalendarEvent;
  /** Accessible name of the button and the menu. */
  label: string;
}

/**
 * «Add to calendar» for one event: Google Calendar, Outlook and an `.ics` download (in the native app,
 * the phone calendar instead of the `.ics`).
 */
export function CalendarEventMenu({ event, label }: CalendarEventMenuProps) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-9" aria-label={label}>
          <CalendarPlus aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={label}>
        <DropdownMenuItem asChild>
          <a href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer">
            <CalendarPlus aria-hidden />
            {t('calendar.google')}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={outlookCalendarUrl(event)} target="_blank" rel="noopener noreferrer">
            <CalendarPlus aria-hidden />
            {t('calendar.outlook')}
          </a>
        </DropdownMenuItem>
        {isNativeApp() ? (
          <DropdownMenuItem
            onSelect={() => {
              addToDeviceCalendar(event).catch(() => toast.error(t('calendar.deviceError')));
            }}
          >
            <CalendarPlus aria-hidden />
            {t('calendar.device')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onSelect={() => {
              downloadIcs(`${slug(event.title)}.ics`, toICalendar([event], { now: new Date() })).catch(() =>
                toast.error(t('common.fileError')),
              );
            }}
          >
            <Download aria-hidden />
            {t('calendar.ics')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
