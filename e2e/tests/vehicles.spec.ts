import { expect, t, test, uniquePlate } from './fixtures';

test('creates a vehicle from the form', async ({ page }, testInfo) => {
  const plate = uniquePlate(testInfo);
  await page.goto('/vehicles/new');
  await page.getByLabel(t('vehicles.fields.make')).fill('Seat');
  await page.getByLabel(t('vehicles.fields.model')).fill('León');
  await page.getByLabel(t('vehicles.fields.plate')).fill(plate);
  await page.getByRole('button', { name: t('vehicles.add') }).click();

  // The URL changes before the page is painted: wait for its title before using it.
  await expect(page.getByRole('heading', { level: 1, name: t('schedules.suggestions.title') })).toBeVisible();
  await page.getByRole('button', { name: t('schedules.suggestions.skip') }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Seat León' })).toBeVisible();
  await expect(page).toHaveURL(/\/vehicles\/[^/]+$/);
  await expect(page.getByText(t('schedules.empty'))).toBeVisible();
  await expect(page.getByText(plate, { exact: true })).toBeVisible();

  await page.goto('/vehicles');
  // `.first()`: a data import running in parallel may duplicate every vehicle of the shared admin.
  await expect(page.getByText(plate, { exact: true }).first()).toBeVisible();
});

test('adds suggested plans after creating a vehicle', async ({ page }, testInfo) => {
  await page.goto('/vehicles/new');
  await page.getByLabel(t('vehicles.fields.make')).fill('Seat');
  await page.getByLabel(t('vehicles.fields.model')).fill('Ibiza');
  await page.getByLabel(t('vehicles.fields.plate')).fill(uniquePlate(testInfo));
  // Bought years ago: counted from the purchase, the plans would start overdue.
  await page.getByLabel(t('vehicles.fields.purchaseDate')).fill('2018-05-01');
  await page.getByLabel(t('vehicles.fields.purchaseOdometer', { unit: 'km' })).fill('3000');
  await page.getByLabel(t('vehicles.fields.currentOdometer', { unit: 'km' })).fill('84000');
  await page.getByRole('button', { name: t('vehicles.add') }).click();

  await expect(page.getByRole('heading', { level: 1, name: t('schedules.suggestions.title') })).toBeVisible();
  const oil = t('schedules.templates.oil');
  const brakes = t('schedules.templates.brakes');
  await page.getByRole('checkbox', { name: oil }).check();
  await page.getByRole('checkbox', { name: brakes }).check();
  await page
    .getByRole('group', { name: oil })
    .getByLabel(t('schedules.fields.intervalDistance', { unit: 'km' }))
    .fill('10.000');
  await page.getByRole('button', { name: t('schedules.suggestions.submit') }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Seat Ibiza' })).toBeVisible();
  const row = (title: string) =>
    page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) });
  await expect(row(oil)).toContainText(t('schedules.status.ok'));
  await expect(row(oil)).toContainText(
    t('schedules.interval.both_other', { count: 12, distance: '10.000 km' }),
  );
  await expect(row(brakes)).toContainText(t('schedules.status.ok'));
  await expect(row(brakes)).toContainText(
    t('schedules.interval.both_other', { count: 12, distance: '20.000 km' }),
  );
});
