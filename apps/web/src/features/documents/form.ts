import { createVehicleDocumentSchema, type VehicleDocument } from '@ikrive/shared';
import { z } from 'zod';
import i18n from '@/i18n';

const shape = createVehicleDocumentSchema.shape;

/**
 * A whole number typed as text; blank → null (required). Stricter than `parseInteger`, which reads "1.5" as
 * 15 (a thousands separator): a warning never reaches 1000 days, so a separator here can only be a decimal.
 */
const parseWholeNumber = (text: string) => {
  const digits = text.trim();
  if (digits === '') return null;
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
};

/**
 * The shared create schema, with the expiry date and the warning days typed as text. `unwrap()` drops the
 * defaults: a blank warning is an error, not 30 days.
 */
export const documentFormSchema = z.object({
  type: shape.type,
  title: shape.title,
  expiryDate: z
    .string()
    .transform((value) => value || null)
    .pipe(shape.expiryDate.unwrap()),
  warnDays: z.string().transform(parseWholeNumber).pipe(shape.warnDays.unwrap()),
  notes: shape.notes,
});

export type DocumentFormInput = z.input<typeof documentFormSchema>;
export type DocumentFormValues = z.output<typeof documentFormSchema>;

/** The new expiry date of a renewal: required and after the `current` one. */
export const renewFormSchema = (current: string) =>
  z.object({
    expiryDate: shape.expiryDate
      .unwrap()
      .unwrap()
      .refine((date) => date > current, { error: () => i18n.t('documents.errors.renewalDate') }),
  });

export type RenewFormInput = z.input<ReturnType<typeof renewFormSchema>>;
export type RenewFormValues = z.output<ReturnType<typeof renewFormSchema>>;

/** Form values for editing `document`, or the defaults of a new one (insurance, warn 30 days before). */
export function defaultsFrom(document?: VehicleDocument): DocumentFormInput {
  return {
    type: document?.type ?? 'insurance',
    title: document?.title ?? '',
    expiryDate: document?.expiryDate ?? '',
    warnDays: String(document?.warnDays ?? 30),
    notes: document?.notes ?? '',
  };
}
