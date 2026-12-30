import {
  CSV_COLUMNS,
  CSV_DATE_FORMATS,
  CSV_DECIMAL_SEPARATORS,
  CSV_FORMATS,
  CSV_REJECT_REASONS,
  CSV_ROW_ERROR_CODES,
  CSV_ROW_KINDS,
  CSV_SKIP_REASONS,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  EXPENSE_CATEGORIES,
  FUEL_ENERGIES,
  FUEL_QUANTITY_UNITS,
  MAINTENANCE_CATEGORIES,
  NOTIFICATION_CHANNEL_TYPES,
  NOTIFICATION_TYPES,
  OIDC_ERROR_CODES,
  SCHEDULE_TEMPLATE_KEYS,
} from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import { DECIMAL_SEPARATOR_KEYS } from '@/features/csv-import/wizard';
import en from './locales/en.json';
import es from './locales/es.json';

/** Dotted paths of every leaf, e.g. `maintenance.fields.date`; array items count as leaves (`auth.proof.0.title`). */
function flatten(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key));
}

describe('locales', () => {
  it('es and en define the same keys', () => {
    expect(flatten(en).sort()).toEqual(flatten(es).sort());
  });

  it('has the password reset texts in both languages', () => {
    expect(es.auth.forgot.link).toBe('He olvidado mi contraseña');
    expect(en.auth.forgot.link).toBe('I forgot my password');
    for (const section of ['forgot', 'reset'] as const) {
      const texts = Object.entries(es.auth[section]);
      expect(texts.length).toBeGreaterThan(0);
      for (const [key, text] of texts) {
        const translated = (en.auth[section] as Record<string, string>)[key];
        expect(text, key).not.toBe('');
        expect(translated, key).toEqual(expect.any(String));
        expect(translated, key).not.toBe('');
        expect(translated, key).not.toBe(text);
      }
    }
  });

  it('has the plug-in hybrid texts in both languages', () => {
    const keys = [
      ...['energy', 'fullTank_charge', 'missedPrevious_charge'].map((key) => `fuel.fields.${key}`),
      ...FUEL_ENERGIES.flatMap((energy) => [`fuel.energyOptions.${energy}`, `fuel.energies.${energy}`]),
      ...['fullTank', 'created', 'updated', 'deleted', 'editLabel', 'deleteLabel'].map(
        (key) => `fuel.${key}_charge`,
      ),
      'fuel.deleteTitle_charge',
      'fuel.deleteDescription_charge',
      'vehicles.form.fuelTypeHasCharges',
      'vehicles.form.fuelTypeHasFuel',
      'stats.metrics.consumptionFuel',
      'stats.metrics.consumptionElectricity',
      'stats.metrics.consumptionBasis',
      'stats.metrics.energyCostPerDistance',
      'stats.metrics.energyCostHint',
      'stats.metrics.totalCostHint_phev',
      'stats.metrics.totalCostHint_phevNoPurchase',
      'stats.pending.consumptionElectricity',
      'stats.charts.consumptionFuel',
      'stats.charts.consumptionElectricity',
      'stats.series.fuelAndCharges',
      'stats.empty.consumptionElectricity',
    ];
    const textAt = (locale: object, key: string) =>
      key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], locale);
    for (const key of keys) {
      const [spanish, english] = [textAt(es, key), textAt(en, key)];
      expect(spanish, key).toEqual(expect.stringMatching(/\S/));
      expect(english, key).toEqual(expect.stringMatching(/\S/));
      expect(english, key).not.toBe(spanish);
    }
  });

  it('has the suggested maintenance texts in both languages', () => {
    for (const locale of [es, en]) {
      expect(Object.keys(locale.schedules.templates)).toEqual([...SCHEDULE_TEMPLATE_KEYS]);
      const { templates, templateHints, suggestions } = locale.schedules;
      expect(Object.keys(templateHints)).toEqual(['timing_belt', 'drive_chain', 'inspection']);
      for (const [key, text] of Object.entries({ ...templates, ...templateHints, ...suggestions })) {
        expect(text, key).toEqual(expect.stringMatching(/\S/));
      }
    }
    expect(es.schedules.templates.battery).toBe('Revisión de la batería de 12 V');
    expect(en.schedules.templates.battery).toBe('12 V battery check');
    for (const section of ['templates', 'templateHints', 'suggestions'] as const) {
      const english: Record<string, string> = en.schedules[section];
      for (const [key, text] of Object.entries(es.schedules[section])) {
        expect(english[key], key).not.toBe(text);
      }
    }
  });

  it('defines a label for every maintenance category', () => {
    for (const locale of [es, en]) {
      for (const category of MAINTENANCE_CATEGORIES) {
        expect(locale.maintenance.categories[category]).toEqual(expect.any(String));
        expect(locale.maintenance.categories[category]).not.toBe('');
      }
    }
  });

  it('defines a label for every expense category', () => {
    for (const locale of [es, en]) {
      for (const category of EXPENSE_CATEGORIES) {
        expect(locale.expenses.categories[category]).toEqual(expect.any(String));
        expect(locale.expenses.categories[category]).not.toBe('');
      }
    }
    expect(es.expenses.categories.other).toBe('Varios');
    expect(en.expenses.categories.other).toBe('Miscellaneous');
  });

  it('defines the estimated due soon text', () => {
    expect(es.schedules.dueSoonByEstimate).toBe('Próximo por la fecha estimada a tu ritmo actual');
    expect(en.schedules.dueSoonByEstimate).toBe('Due soon by the date estimated at your current pace');
  });

  it('defines a label for every notification type', () => {
    for (const locale of [es, en]) {
      for (const type of NOTIFICATION_TYPES) {
        expect(locale.notifications.types[type]).toEqual(expect.any(String));
        expect(locale.notifications.types[type]).not.toBe('');
      }
    }
    expect(es.notifications.types.backup_failed).toBe('Copia de seguridad fallida');
    expect(en.notifications.types.backup_failed).toBe('Backup failed');
  });

  it('defines a label for every document type', () => {
    for (const locale of [es, en]) {
      for (const type of DOCUMENT_TYPES) {
        expect(locale.documents.types[type]).toEqual(expect.any(String));
        expect(locale.documents.types[type]).not.toBe('');
      }
    }
  });

  it('defines a label for every document status', () => {
    for (const locale of [es, en]) {
      for (const status of DOCUMENT_STATUSES) {
        expect(locale.documents.status[status]).toEqual(expect.any(String));
        expect(locale.documents.status[status]).not.toBe('');
      }
    }
  });

  it('defines a label for every notification channel type', () => {
    for (const locale of [es, en]) {
      for (const type of NOTIFICATION_CHANNEL_TYPES) {
        expect(locale.notificationChannels.types[type]).toEqual(expect.any(String));
        expect(locale.notificationChannels.types[type]).not.toBe('');
      }
    }
  });

  it('defines a label for every fuel quantity unit', () => {
    for (const locale of [es, en]) {
      for (const unit of FUEL_QUANTITY_UNITS) {
        expect(locale.fuel.units[unit]).toEqual(expect.any(String));
        expect(locale.fuel.units[unit]).not.toBe('');
      }
    }
  });

  it('defines a label for every CSV import value', () => {
    for (const locale of [es, en]) {
      const labels = locale.csvImport;
      const groups: [Record<string, string>, readonly string[]][] = [
        [labels.formats, CSV_FORMATS],
        [labels.kinds, CSV_ROW_KINDS],
        [labels.columns, CSV_COLUMNS],
        [labels.dateFormats, CSV_DATE_FORMATS],
        [
          labels.decimalSeparators,
          CSV_DECIMAL_SEPARATORS.map((separator) => DECIMAL_SEPARATOR_KEYS[separator]),
        ],
        [labels.errorCodes, CSV_ROW_ERROR_CODES],
        [labels.rejectReasons, CSV_REJECT_REASONS],
        [labels.skipReasons, CSV_SKIP_REASONS],
      ];
      for (const [group, values] of groups) {
        for (const value of values) {
          expect(group[value]).toEqual(expect.any(String));
          expect(group[value]).not.toBe('');
        }
      }
    }
  });

  it('defines a message for every OIDC error code', () => {
    for (const locale of [es, en]) {
      for (const code of OIDC_ERROR_CODES) {
        expect(locale.auth.oidcErrors[code]).toEqual(expect.any(String));
        expect(locale.auth.oidcErrors[code]).not.toBe('');
      }
    }
  });

  it('explains how to link from account_not_linked', () => {
    expect(es.auth.oidcErrors.account_not_linked).toMatch(/contraseña/);
    expect(es.auth.oidcErrors.account_not_linked).toMatch(/Ajustes/);
    expect(es.auth.oidcErrors.account_not_linked).toMatch(/web/);
    expect(en.auth.oidcErrors.account_not_linked).toMatch(/password/);
    expect(en.auth.oidcErrors.account_not_linked).toMatch(/Settings/);
    expect(en.auth.oidcErrors.account_not_linked).toMatch(/web/);
  });

  it('has the API docs link texts in both languages', () => {
    expect(es.apiTokens).toMatchObject({
      docs: 'Ver la documentación de la API',
      docsInNewTab: '(se abre en una pestaña nueva)',
      docsInBrowser: '(se abre en el navegador)',
      docsError: 'No se ha podido abrir la documentación',
    });
    expect(en.apiTokens).toMatchObject({
      docs: 'View the API documentation',
      docsInNewTab: '(opens in a new tab)',
      docsInBrowser: '(opens in the browser)',
      docsError: 'Could not open the documentation',
    });
  });

  it('has the change password texts in both languages', () => {
    expect(es.settings.password).toEqual({
      title: 'Contraseña',
      description:
        'Al cambiarla se cierra la sesión en tus demás dispositivos. Los tokens de API siguen funcionando: revócalos aparte si hace falta.',
      current: 'Contraseña actual',
      new: 'Contraseña nueva',
      confirm: 'Repite la contraseña nueva',
      mismatch: 'Las contraseñas no coinciden.',
      submit: 'Cambiar contraseña',
      changed: 'Contraseña cambiada',
      wrongCurrent: 'La contraseña actual no es correcta.',
      invalidNew: 'La contraseña debe tener entre {{min}} y {{max}} caracteres.',
      tooManyAttempts: 'Demasiados intentos. Espera unos segundos y vuelve a probar.',
      error: 'No se ha podido cambiar la contraseña. Vuelve a intentarlo.',
    });
    expect(en.settings.password).toEqual({
      title: 'Password',
      description:
        'Changing it signs you out on your other devices. API tokens keep working: revoke them separately if needed.',
      current: 'Current password',
      new: 'New password',
      confirm: 'Repeat the new password',
      mismatch: 'The passwords do not match.',
      submit: 'Change password',
      changed: 'Password changed',
      wrongCurrent: 'The current password is wrong.',
      invalidNew: 'The password must be {{min}} to {{max}} characters long.',
      tooManyAttempts: 'Too many attempts. Wait a few seconds and try again.',
      error: 'The password could not be changed. Try again.',
    });
  });

  it('the CSV import texts mention the other expenses', () => {
    for (const locale of [es, en]) {
      const otherExpenses = locale.expenses.title.toLowerCase();
      expect(locale.csvImport.settingsCard.description).toContain(otherExpenses);
      expect(locale.csvImport.description).toContain(otherExpenses);
    }
  });

  it('en uses English quotation marks, not Spanish angle quotes', () => {
    expect(JSON.stringify(en)).not.toMatch(/[«»]/);
  });
});
