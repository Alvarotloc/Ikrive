import { createVehicle, expect, PNG_8x8, t, test, uniquePlate } from './fixtures';

/** The day `days` days from today as `YYYY-MM-DD` (UTC, like the browser of the tests). */
const daysFromToday = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const png = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG_8x8 });

test('creates, renews and deletes a document with its file', async ({ page }, testInfo) => {
  const vehicle = await createVehicle(page.request, {
    make: 'Renault',
    model: 'Clio',
    plate: uniquePlate(testInfo),
  });
  const title = 'Póliza E2E';
  await page.goto(`/vehicles/${vehicle.id}`);
  // The card of the section: the heading sits in its header.
  const section = page.getByRole('heading', { name: t('documents.title'), exact: true }).locator('../..');
  await expect(section.getByText(t('documents.empty'))).toBeVisible();

  // Already expired, with its file.
  await section.getByRole('button', { name: t('documents.add') }).click();
  const form = page.getByRole('dialog', { name: t('documents.add') });
  await form.getByLabel(t('documents.fields.title')).fill(title);
  await form.getByLabel(t('documents.fields.expiryDate')).fill('2026-01-31');
  await form.getByLabel(t('documents.attachments.fileInput')).setInputFiles(png('poliza-2026.png'));
  await expect(form.getByText('poliza-2026.png', { exact: true })).toBeVisible();
  await form.getByRole('button', { name: t('common.save') }).click();
  await expect(form).toBeHidden();

  const rows = section.getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(title);
  await expect(rows.first().getByText(t('documents.status.expired'), { exact: true })).toBeVisible();

  // Renewed with a new file.
  await section.getByRole('button', { name: t('documents.renewLabel', { title }) }).click();
  const renewal = page.getByRole('dialog', { name: t('documents.renew') });
  await renewal.getByLabel(t('documents.fields.newExpiryDate')).fill(daysFromToday(365));
  await renewal.getByLabel(t('documents.attachments.fileInput')).setInputFiles(png('poliza-nueva.png'));
  await renewal.getByRole('button', { name: t('common.save') }).click();
  await expect(renewal).toBeHidden();
  await expect(rows.first().getByText(t('documents.status.valid'), { exact: true })).toBeVisible();
  await expect(rows.first().getByText(t('documents.status.expired'), { exact: true })).toBeHidden();

  // The previous file is still there, next to the new one.
  await section.getByRole('button', { name: t('documents.attachments.open', { title }) }).click();
  const files = page.getByRole('dialog', { name: t('documents.attachments.title') });
  for (const name of ['poliza-2026.png', 'poliza-nueva.png']) {
    await expect(files.getByRole('button', { name: t('attachments.view', { name }) })).toBeVisible();
  }
  await expect(files.getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(files).toBeHidden();

  await section.getByRole('button', { name: t('documents.deleteLabel', { title }) }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText(t('documents.deleteDescription'));
  await confirm.getByRole('button', { name: t('common.delete') }).click();
  await expect(page.getByText(t('documents.deleted'))).toBeVisible();
  await expect(section.getByText(t('documents.empty'))).toBeVisible();
});

test('fits a 375 px screen', async ({ page }, testInfo) => {
  const vehicle = await createVehicle(page.request, {
    make: 'Renault',
    model: 'Megane',
    plate: uniquePlate(testInfo),
  });
  const documents = [
    { type: 'insurance', title: 'Póliza caducada', expiryDate: '2020-01-31' },
    { type: 'registration', title: 'P'.repeat(120), expiryDate: daysFromToday(10), warnDays: 30 },
    {
      type: 'inspection',
      title: 'ITV de la furgoneta de reparto '.repeat(3),
      expiryDate: daysFromToday(365),
    },
  ];
  for (const data of documents) {
    const response = await page.request.post(`/api/vehicles/${vehicle.id}/documents`, { data });
    expect(response.status(), await response.text()).toBe(201);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/vehicles/${vehicle.id}`);
  const section = page.getByRole('heading', { name: t('documents.title'), exact: true }).locator('../..');
  const rows = section.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  for (const status of ['valid', 'expiring', 'expired']) {
    await expect(section.getByText(t(`documents.status.${status}`), { exact: true })).toBeVisible();
  }

  const overflow = await page.locator('html').evaluate((html) => html.scrollWidth - html.clientWidth);
  expect(overflow).toBe(0);
  // Nothing sticks out of its row and the actions have a line of their own, below the text.
  const layout = await rows.evaluateAll((items) =>
    items.map((row) => {
      const { left, right } = row.getBoundingClientRect();
      const card = row.parentElement?.parentElement?.getBoundingClientRect();
      const text = row.querySelector('strong')?.parentElement?.getBoundingClientRect();
      const actions = [...row.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
      return {
        inside: [...row.querySelectorAll('span, strong')].every((node) => {
          const box = node.getBoundingClientRect();
          return box.left >= left - 1 && box.right <= right + 1;
        }),
        actions: actions.length,
        actionsInside: actions.every(
          (box) => card !== undefined && box.left >= card.left && box.right <= right + 1,
        ),
        actionsBelow: actions.every((box) => text !== undefined && box.top >= text.bottom),
        oneLine: new Set(actions.map((box) => Math.round(box.top))).size === 1,
      };
    }),
  );
  expect(layout).toEqual(
    documents.map(() => ({
      inside: true,
      actions: 5,
      actionsInside: true,
      actionsBelow: true,
      oneLine: true,
    })),
  );
});
