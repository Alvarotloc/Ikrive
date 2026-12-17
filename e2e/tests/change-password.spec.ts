import type { Page } from '@playwright/test';
import { expect, t, test } from './fixtures';

// Its own account: the change closes every session, and the other tests share the admin's.
test.use({ storageState: { cookies: [], origins: [] } });

const PASSWORD = 'e2e-old-password';
const NEW_PASSWORD = 'e2e-new-password';

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel(t('auth.email')).fill(email);
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('button', { name: t('auth.login') }).click();
}

test('changes the password, keeps this session and closes the others', async ({
  page,
  browser,
  extraHTTPHeaders,
}, testInfo) => {
  const email = `password-${testInfo.testId}-${testInfo.repeatEachIndex}@e2e.test`;
  const account = { name: 'Password E2E', email, password: PASSWORD };
  const signedUp = await page.request.post('/api/auth/sign-up/email', { data: account });
  expect(signedUp.status(), await signedUp.text()).toBe(200);

  // The same account on another device.
  const otherContext = await browser.newContext({ extraHTTPHeaders });
  const other = await otherContext.newPage();
  await other.goto('/login');
  await signIn(other, email, PASSWORD);
  await expect(other).toHaveURL('/');

  await page.goto('/settings');
  await page.getByLabel(t('settings.password.current')).fill(PASSWORD);
  await page.getByLabel(t('settings.password.new'), { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel(t('settings.password.confirm')).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: t('settings.password.submit') }).click();
  await expect(page.getByText(t('settings.password.changed'))).toBeVisible();
  await expect(page.getByLabel(t('settings.password.current'))).toHaveValue('');

  // This device is still signed in; the other one is not.
  await page.reload();
  await expect(page).toHaveURL('/settings');
  await expect(page.getByRole('heading', { name: t('settings.password.title') })).toBeVisible();
  await other.reload();
  await expect(other).toHaveURL(/\/login/);

  // Only the new password signs in.
  await signIn(other, email, PASSWORD);
  await expect(other.getByRole('alert')).toHaveText(t('auth.invalidCredentials'));
  await signIn(other, email, NEW_PASSWORD);
  await expect(other).toHaveURL('/');

  await otherContext.close();
});
