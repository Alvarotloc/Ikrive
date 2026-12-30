import { zodResolver } from '@hookform/resolvers/zod';
import {
  type MaintenanceSchedule,
  type SuggestedSchedule,
  suggestedSchedules,
  type Vehicle,
} from '@ikrive/shared';
import { useId, useState } from 'react';
import { type UseFormReturn, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Warning } from '@/components/warning';
import { todayIso, useFormat } from '@/lib/format';
import { useAddSuggestedSchedules } from './queries';
import {
  type SuggestionsFormInput,
  type SuggestionsFormValues,
  suggestionDefaults,
  suggestionsFormSchema,
  toSuggestionBody,
} from './suggestions';

/** Templates with a hint under their interval. */
const HINTS = ['timing_belt', 'drive_chain', 'inspection'] as const;

interface SuggestionsFormProps {
  vehicle: Pick<Vehicle, 'id' | 'type' | 'fuelType' | 'odometer'>;
  /** Schedules the vehicle already has. */
  schedules: readonly MaintenanceSchedule[];
  /** Leaves the page, after adding the selected schedules or without adding any. */
  onDone: () => Promise<void>;
}

/** Schedules suggested for a vehicle: the user picks which ones to add, with their intervals and last time. */
export function SuggestionsForm({ vehicle, schedules, onDone }: SuggestionsFormProps) {
  const { t } = useTranslation();
  const { distanceUnit } = useFormat();
  const [suggestions] = useState(() => suggestedSchedules(vehicle, distanceUnit));
  const add = useAddSuggestedSchedules(vehicle.id);
  const form = useForm<SuggestionsFormInput, unknown, SuggestionsFormValues>({
    resolver: zodResolver(suggestionsFormSchema(suggestions, distanceUnit)),
    defaultValues: suggestionDefaults(suggestions),
  });
  const { errors, isSubmitting } = form.formState;
  const values = useWatch({ control: form.control });
  const noneSelected = !suggestions.some(({ key }) => values[key]?.selected);
  // Not `isSubmitting`: disabled during the validation, the first invalid field could not get the focus.
  // Once everything is saved the form stays disabled until the page changes.
  const saving = add.isPending || add.data?.failed === false;
  const lastDoneHelpId = useId();
  const odometer = vehicle.odometer?.value ?? null;

  const onSubmit = form.handleSubmit(async (submitted) => {
    const today = todayIso();
    const items = suggestions.flatMap((suggestion) => {
      const row = submitted[suggestion.key];
      if (!row?.selected) return [];
      const title = t(`schedules.templates.${suggestion.key}`);
      const body = toSuggestionBody(suggestion, row, { title, unit: distanceUnit, odometer, today });
      return [{ key: suggestion.key, body }];
    });
    const { saved, failed } = await add.mutateAsync(items);
    if (failed) {
      // The created ones stay; retrying only sends the rest.
      for (const key of saved) form.setValue(`${key}.selected`, false);
      const message =
        saved.length === 0
          ? t('common.error')
          : t('schedules.suggestions.partial', { saved: saved.length, total: items.length });
      return form.setError('root', { message });
    }
    toast.success(t('schedules.suggestions.added', { count: saved.length }));
    await onDone();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <div className="grid gap-3">
        <Warning>{t('schedules.suggestions.disclaimer')}</Warning>
        <p id={lastDoneHelpId} className="text-sm text-muted-foreground">
          {t('schedules.suggestions.lastDoneHelp')}
        </p>
        {odometer === null && (
          <p className="text-sm text-muted-foreground">
            {t('schedules.suggestions.noOdometer', { unit: distanceUnit })}
          </p>
        )}
      </div>
      <Card>
        <fieldset disabled={saving} className="min-w-0">
          <legend className="sr-only">{t('schedules.suggestions.title')}</legend>
          <ul className="divide-y px-5 py-2 sm:px-7">
            {suggestions.map((suggestion) => (
              <SuggestionRow
                key={suggestion.key}
                suggestion={suggestion}
                form={form}
                selected={values[suggestion.key]?.selected ?? false}
                existing={schedules.filter(({ category }) => category === suggestion.category)}
                lastDoneHelpId={lastDoneHelpId}
              />
            ))}
          </ul>
        </fieldset>
      </Card>
      {errors.root?.message && (
        <p className="text-sm text-destructive" role="alert">
          {String(errors.root.message)}
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" disabled={saving} onClick={onDone}>
          {t('schedules.suggestions.skip')}
        </Button>
        <Button type="submit" disabled={noneSelected || isSubmitting || saving}>
          {t('schedules.suggestions.submit')}
        </Button>
      </div>
    </form>
  );
}

interface SuggestionRowProps {
  suggestion: SuggestedSchedule;
  form: UseFormReturn<SuggestionsFormInput, unknown, SuggestionsFormValues>;
  selected: boolean;
  /** Schedules of the vehicle in the same category. */
  existing: readonly MaintenanceSchedule[];
  lastDoneHelpId: string;
}

/** A suggestion and, while selected, its fields. Unselecting hides them but keeps their text. */
function SuggestionRow({ suggestion, form, selected, existing, lastDoneHelpId }: SuggestionRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const { key, category, intervalMonths, intervalDistance, lastDoneDateRequired } = suggestion;
  const id = `suggestion-${key}`;
  const hint = HINTS.find((hinted) => hinted === key);
  const errors = form.formState.errors[key];

  type Field = 'intervalMonths' | 'intervalDistance' | 'lastDoneDate' | 'lastDoneOdometer';
  const field = (name: Field) => ({
    id: `${id}-${name}`,
    label: t(`schedules.fields.${name}`, { unit: format.distanceUnit }),
    error: errors?.[name]?.message,
  });
  const input = (name: Field) => ({
    id: `${id}-${name}`,
    'aria-invalid': Boolean(errors?.[name]),
    ...form.register(`${key}.${name}`),
  });

  return (
    <li className="py-3">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
        <input
          type="checkbox"
          className="size-5 shrink-0 cursor-pointer accent-primary"
          aria-describedby={`${id}-details`}
          {...form.register(`${key}.selected`)}
        />
        <span id={`${id}-title`} className="min-w-0 break-words">
          {t(`schedules.templates.${key}`)}
        </span>
      </label>
      <div id={`${id}-details`} className="grid gap-1 pl-8 text-sm text-muted-foreground">
        <p>
          {intervalDistance === null
            ? t('schedules.interval.months', { count: intervalMonths })
            : t('schedules.interval.both', {
                count: intervalMonths,
                distance: format.distance(intervalDistance),
              })}
        </p>
        {hint && <p>{t(`schedules.templateHints.${hint}`)}</p>}
        {existing.length > 0 && (
          <p className="font-medium break-words text-foreground">
            {t('schedules.suggestions.existing', {
              category: t(`maintenance.categories.${category}`),
              titles: existing.map(({ title }) => title).join(', '),
            })}
          </p>
        )}
      </div>
      {selected && (
        <fieldset
          aria-labelledby={`${id}-title`}
          className="grid min-w-0 items-start gap-5 pt-4 pb-3 sm:grid-cols-2 sm:pl-8"
        >
          <FormField {...field('intervalMonths')}>
            <Input inputMode="numeric" autoComplete="off" {...input('intervalMonths')} />
          </FormField>
          <FormField {...field('intervalDistance')}>
            <Input inputMode="numeric" autoComplete="off" {...input('intervalDistance')} />
          </FormField>
          <FormField {...field('lastDoneDate')}>
            <Input
              type="date"
              max={todayIso()}
              {...input('lastDoneDate')}
              // A blank date does not count from today when it is required.
              {...(lastDoneDateRequired ? { 'aria-required': true } : { 'aria-describedby': lastDoneHelpId })}
            />
          </FormField>
          <FormField {...field('lastDoneOdometer')}>
            <Input
              inputMode="numeric"
              autoComplete="off"
              aria-describedby={lastDoneHelpId}
              {...input('lastDoneOdometer')}
            />
          </FormField>
        </fieldset>
      )}
    </li>
  );
}
