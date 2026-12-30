import {
  type CreateMaintenanceScheduleInput,
  type DistanceUnit,
  hasScheduleInterval,
  type SuggestedSchedule,
  suggestedLastDone,
  suggestedWarnings,
} from '@ikrive/shared';
import { z } from 'zod';
import i18n from '@/i18n';
import { intervalRequired, scheduleValueFields } from './form';

/** The last done date of the inspection: blank is an error with its own explanation. */
const requiredLastDoneDate = z
  .string()
  .min(1, { error: () => i18n.t('schedules.suggestions.inspectionDateRequired'), abort: true })
  .pipe(scheduleValueFields.lastDoneDate);

/** The fields of an unselected suggestion keep whatever was typed. */
const unselectedFields = {
  intervalMonths: z.string(),
  intervalDistance: z.string(),
  lastDoneDate: z.string(),
  lastDoneOdometer: z.string(),
};

/** One suggestion: its values only count, and are only validated, while it is selected. */
const rowSchema = (unit: DistanceUnit, { lastDoneDateRequired }: SuggestedSchedule) =>
  z.discriminatedUnion('selected', [
    z.object({ selected: z.literal(false), ...unselectedFields }),
    z
      .object({
        selected: z.literal(true),
        ...scheduleValueFields,
        lastDoneDate: lastDoneDateRequired ? requiredLastDoneDate : scheduleValueFields.lastDoneDate,
      })
      .refine(hasScheduleInterval, intervalRequired(unit)),
  ]);

export const suggestionsFormSchema = (suggestions: readonly SuggestedSchedule[], unit: DistanceUnit) =>
  z.object(Object.fromEntries(suggestions.map((item) => [item.key, rowSchema(unit, item)])));

/** Form of the suggested schedules, by template key. */
export type SuggestionsFormInput = z.input<ReturnType<typeof suggestionsFormSchema>>;
export type SuggestionsFormValues = z.output<ReturnType<typeof suggestionsFormSchema>>;
export type SelectedValues = Extract<SuggestionsFormValues[string], { selected: true }>;

/** Nothing selected, the suggested intervals filled in and the last time blank. */
export const suggestionDefaults = (suggestions: readonly SuggestedSchedule[]): SuggestionsFormInput =>
  Object.fromEntries(
    suggestions.map(({ key, intervalMonths, intervalDistance }) => [
      key,
      {
        selected: false,
        intervalMonths: String(intervalMonths),
        intervalDistance: intervalDistance === null ? '' : String(intervalDistance),
        lastDoneDate: '',
        lastDoneOdometer: '',
      },
    ]),
  );

interface SuggestionContext {
  /** Name of the suggestion in the user's language, saved as typed text. */
  title: string;
  unit: DistanceUnit;
  /** Latest reading of the vehicle, or null. */
  odometer: number | null;
  today: string;
}

/**
 * Body of `POST` for a selected suggestion. Always sends both last done values: left out, the API would
 * start them at the purchase of the vehicle.
 */
export function toSuggestionBody(
  { category }: Pick<SuggestedSchedule, 'category'>,
  { intervalMonths, intervalDistance, lastDoneDate, lastDoneOdometer }: SelectedValues,
  { title, unit, odometer, today }: SuggestionContext,
): CreateMaintenanceScheduleInput {
  return {
    title,
    category,
    intervalMonths,
    intervalDistance,
    ...suggestedWarnings({ intervalMonths, intervalDistance }, unit),
    ...suggestedLastDone({ lastDoneDate, lastDoneOdometer }, odometer, today),
  };
}
