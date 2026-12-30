import { createVehicle, expect, literal, t, test, uniquePlate } from './fixtures';

const refuels = [
  { date: '2026-10-01', odometer: '10000', quantity: '40', totalPrice: '60' },
  { date: '2026-10-15', odometer: '10500', quantity: '30', totalPrice: '45' },
];

test('adds two full-tank fuel logs and shows the average consumption', async ({ page }, testInfo) => {
  const vehicle = await createVehicle(page.request, {
    make: 'Renault',
    model: 'Clio',
    plate: uniquePlate(testInfo),
  });
  await page.goto(`/vehicles/${vehicle.id}`);
  const consumption = page.getByText(t('stats.metrics.consumption'), { exact: true }).locator('..');
  await expect(consumption).toContainText(t('stats.pending.consumption'));

  for (const refuel of refuels) {
    await page.getByRole('button', { name: t('fuel.add') }).click();
    const form = page.getByRole('dialog', { name: t('fuel.add') });
    await form.getByLabel(t('fuel.fields.odometer', { unit: 'km' })).fill(refuel.odometer);
    await form.getByLabel(t('fuel.fields.quantity', { unit: 'L' })).fill(refuel.quantity);
    await form.getByLabel(t('fuel.fields.totalPrice', { currency: 'EUR' })).fill(refuel.totalPrice);
    await expect(form.getByLabel(t('fuel.fields.fullTank'))).toBeChecked();
    await form.getByLabel(t('fuel.fields.date')).fill(refuel.date);
    await form.getByRole('button', { name: t('common.save') }).click();
    await expect(form).toBeHidden();
  }

  const editLabel = new RegExp(`^${literal(t('fuel.editLabel', { date: '' }))}`);
  await expect(page.getByRole('button', { name: editLabel })).toHaveCount(2);
  // 30 L over 500 km.
  await expect(consumption).toContainText('6 L/100 km');
  await expect(consumption).not.toContainText(t('stats.pending.consumption'));
});

const phevLogs = [
  { energy: 'fuel', date: '2026-10-01', odometer: '10000', quantity: '40', totalPrice: '60' },
  { energy: 'electricity', date: '2026-10-05', odometer: '10100', quantity: '10', totalPrice: '1.80' },
  { energy: 'electricity', date: '2026-10-10', odometer: '10300', quantity: '12', totalPrice: '2.16' },
  { energy: 'fuel', date: '2026-10-15', odometer: '10500', quantity: '10', totalPrice: '15' },
] as const;

test('adds fuel and charges to a plug-in hybrid and shows both consumptions', async ({ page }, testInfo) => {
  const phev = { make: 'Kia', model: 'Niro', plate: uniquePlate(testInfo), fuelType: 'plugin_hybrid' };
  const vehicle = await createVehicle(page.request, phev);
  await page.goto(`/vehicles/${vehicle.id}`);
  const metric = (key: string) => page.getByText(t(key), { exact: true }).locator('..');
  const fuel = metric('stats.metrics.consumptionFuel');
  const electricity = metric('stats.metrics.consumptionElectricity');
  await expect(fuel).toContainText(t('stats.pending.consumption'));
  await expect(electricity).toContainText(t('stats.pending.consumptionElectricity'));

  for (const log of phevLogs) {
    const isCharge = log.energy === 'electricity';
    const unit = isCharge ? 'kWh' : 'L';
    await page.getByRole('button', { name: t('fuel.add') }).click();
    const form = page.getByRole('dialog', { name: t('fuel.add') });
    await expect(form.getByRole('radio', { name: t('fuel.energyOptions.fuel') })).toBeChecked();
    if (isCharge) await form.getByRole('radio', { name: t('fuel.energyOptions.electricity') }).check();
    await form.getByLabel(t('fuel.fields.odometer', { unit: 'km' })).fill(log.odometer);
    await form.getByLabel(t('fuel.fields.quantity', { unit })).fill(log.quantity);
    await form.getByLabel(t('fuel.fields.totalPrice', { currency: 'EUR' })).fill(log.totalPrice);
    await expect(
      form.getByLabel(t(isCharge ? 'fuel.fields.fullTank_charge' : 'fuel.fields.fullTank')),
    ).toBeChecked();
    await form.getByLabel(t('fuel.fields.date')).fill(log.date);
    await form.getByRole('button', { name: t('common.save') }).click();
    await expect(form).toBeHidden();
  }

  const row = (editKey: string) =>
    page.getByRole('listitem').filter({
      has: page.getByRole('button', { name: new RegExp(`^${literal(t(editKey, { date: '' }))}`) }),
    });
  const [fuelRows, chargeRows] = [row('fuel.editLabel'), row('fuel.editLabel_charge')];
  await expect(fuelRows).toHaveCount(2);
  await expect(chargeRows).toHaveCount(2);
  await expect(fuelRows.first()).toContainText('10 L');
  await expect(chargeRows.first()).toContainText('12 kWh');
  // 10 L over the 500 km between full tanks and 12 kWh over the 200 km between full charges.
  await expect(fuel).toContainText('2 L/100 km');
  await expect(electricity).toContainText('6 kWh/100 km');
});
