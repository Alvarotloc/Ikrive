import type { UseFormRegisterReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormField } from '@/components/form-field';
import { Input } from '@/components/ui/input';

/** A registered field and its error, as the form shows it. */
interface RecurrenceField {
  registration: UseFormRegisterReturn;
  error?: string | undefined;
}

interface RecurrenceFieldsProps {
  /** Prefix of the control ids: `expense` in the expense form, `renewal` in the renewal. */
  idPrefix: string;
  /** Whether the box is ticked (watched by the form): the interval and the end date show only then. */
  recurring: boolean;
  checkbox: UseFormRegisterReturn;
  months: RecurrenceField;
  /** The optional end date, not before `min` (the expense date); omit it to ask only for the interval. */
  end?: RecurrenceField & { min: string };
}

/**
 * The «Recurring expense» box and, while ticked, its interval in months and optional end date. Shared by the
 * expense form and the renewal of a document. Unticking hides the fields but keeps their text.
 */
export function RecurrenceFields({ idPrefix, recurring, checkbox, months, end }: RecurrenceFieldsProps) {
  const { t } = useTranslation();
  const monthsId = `${idPrefix}-recurrenceMonths`;
  const endId = `${idPrefix}-recurrenceEndDate`;

  return (
    <div className="grid gap-5">
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 cursor-pointer accent-primary" {...checkbox} />
        {t('expenses.fields.recurring')}
      </label>
      {recurring && (
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <FormField id={monthsId} label={t('expenses.fields.recurrenceMonths')} error={months.error}>
            <Input
              id={monthsId}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={Boolean(months.error)}
              {...months.registration}
            />
          </FormField>
          {end && (
            <FormField id={endId} label={t('expenses.fields.recurrenceEndDate')} error={end.error}>
              <Input
                id={endId}
                type="date"
                min={end.min || undefined}
                aria-invalid={Boolean(end.error)}
                {...end.registration}
              />
            </FormField>
          )}
        </div>
      )}
    </div>
  );
}
