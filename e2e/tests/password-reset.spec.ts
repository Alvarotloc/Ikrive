import type { Page } from '@playwright/test';
import { startFakeSmtp } from '../../apps/api/test/fake-smtp';
import { smtpPort } from '../server-config';
import { expect, literal, t, test } from './fixtures';

// Its own account: the reset closes every session, and the other tests share the admin's.
test.use({ storageState: { cookies: [], origins: [] } });

const PASSWORD = 'e2e-old-password';
const NEW_PASSWORD = 'e2e-new-password';

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel(t('auth.email')).fill(email);
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('button', { name: t('auth.login') }).click();
}

test('resets a forgotten password with the link of the mail and closes the sessions', async ({
  page,
  browser,
  baseURL,
  extraHTTPHeaders,
}, testInfo) => {
  const email = `reset-${testInfo.testId}-${testInfo.repeatEachIndex}@e2e.test`;
  const account = { name: 'Reset E2E', email, password: PASSWORD };
  const smtp = await startFakeSmtp({ port: smtpPort });
  // The same account on another device; `page` has no session.
  const otherContext = await browser.newContext({ extraHTTPHeaders });
  try {
    const signedUp = await otherContext.request.post('/api/auth/sign-up/email', { data: account });
    expect(signedUp.status(), await signedUp.text()).toBe(200);
    const other = await otherContext.newPage();
    await other.goto('/settings');
    await expect(other.getByRole('heading', { name: t('settings.password.title') })).toBeVisible();

    await page.goto('/login');
    await page.getByRole('link', { name: t('auth.forgot.link') }).click();
    await expect(page).toHaveURL('/forgot-password');
    // The URL changes before the page does, and the login also has an email field.
    await expect(page.getByRole('heading', { name: t('auth.forgot.title') })).toBeVisible();
    await page.getByLabel(t('auth.email')).fill(email);
    await page.getByRole('button', { name: t('auth.forgot.submit') }).click();
    await expect(page.getByRole('status')).toHaveText(t('auth.forgot.sent'));

    await expect.poll(() => smtp.mails.length).toBe(1);
    const [mail] = smtp.mails;
    expect(mail?.to).toEqual([email]);
    const link = mail?.text.match(
      new RegExp(`^${literal(`${baseURL}/reset-password#token=`)}\\S+$`, 'm'),
    )?.[0];
    if (!link) throw new Error(`The mail has no link: ${mail?.text}`);

    await page.goto(link);
    await expect(page).toHaveURL('/reset-password');
    await page.getByLabel(t('settings.password.new'), { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel(t('settings.password.confirm')).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: t('auth.reset.submit') }).click();
    await expect(page.getByText(t('auth.reset.changed'))).toBeVisible();
    await expect(page).toHaveURL('/login');

    // The other device is signed out.
    await other.reload();
    await expect(other).toHaveURL(/\/login/);

    // Only the new password signs in.
    await signIn(page, email, PASSWORD);
    await expect(page.getByRole('alert')).toHaveText(t('auth.invalidCredentials'));
    await signIn(page, email, NEW_PASSWORD);
    await expect(page).toHaveURL('/');
  } finally {
    await otherContext.close();
    await smtp.close();
  }
});
