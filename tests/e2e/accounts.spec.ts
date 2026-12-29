import { expect, test, type Page } from '@playwright/test';
import { scanAccessibility } from './accessibility';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Functional journeys run with reduced motion: they test behavior, not
// animation, and secondary browser windows can stall animation frames in CI.
// Motion itself is covered by foundation.spec.ts with motion enabled.
test.use({ reducedMotion: 'reduce' });

const password = 'test-only citizen passphrase 937';
const email = () => `browser-${randomUUID()}@example.test`;
async function register(page: Page, address: string) {
  await page.goto('/register');
  const formScan = await scanAccessibility(page);
  expect(formScan.violations).toEqual([]);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page
    .getByRole('button', { name: 'Show password', exact: true })
    .click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
    'type',
    'text',
  );
  await page
    .getByRole('button', { name: 'Hide password', exact: true })
    .click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
    'type',
    'password',
  );
  await page.getByLabel('Your name', { exact: true }).fill('Test Citizen');
  await page.getByLabel('Email address', { exact: true }).fill(address);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText('Your account is ready');
}
async function login(page: Page, address: string, secret = password) {
  await page.goto('/sign-in');
  await page.getByLabel('Email address', { exact: true }).fill(address);
  await page.getByLabel('Password', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole('heading', { name: 'Your account', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Sign out', exact: true }),
  ).toBeVisible();
}

test('citizen can register, sign in, refresh and sign out without browser storage tokens', async ({
  page,
  context,
}, testInfo) => {
  const address = email();
  await page.goto('/register');
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'highlighted',
  );
  await expect(
    page.getByLabel('Email address', { exact: true }),
  ).toHaveAttribute('aria-invalid', 'true');
  await register(page, address);
  const scan = await scanAccessibility(page);
  expect(scan.violations).toEqual([]);
  await login(page, address);
  await expect(page.getByText(address, { exact: true })).toBeVisible();
  const session = (await context.cookies()).find(
    (cookie) => cookie.name === 'civiq_session',
  );
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe('Lax');
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    'civiq_session',
  );
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.reload();
  await expect(page.getByText(address, { exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('citizen-account.png'),
    fullPage: true,
    scale: 'css',
  });
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/account');
  await expect(
    page.getByRole('heading', { name: 'Sign in to continue' }),
  ).toBeVisible();
});

test('password recovery works through the private test outbox and invalidates the old session', async ({
  page,
}) => {
  const address = email();
  await register(page, address);
  await login(page, address);
  await page.goto('/forgot-password');
  await page.getByLabel('Email address').fill(address);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText(
    'If an active account matches',
  );
  const file = path.resolve(
    '.cache/e2e-mail',
    `${createHash('sha256').update(address).digest('hex')}.json`,
  );
  let resetUrl = '';
  await expect
    .poll(async () => {
      try {
        const mail = JSON.parse(await readFile(file, 'utf8')) as {
          resetUrl: string;
        };
        resetUrl = mail.resetUrl;
        return !!resetUrl;
      } catch {
        return false;
      }
    })
    .toBe(true);
  await page.goto(resetUrl);
  await page
    .getByLabel('New password', { exact: true })
    .fill('test-only replacement passphrase 493');
  await page
    .getByLabel('Confirm password', { exact: true })
    .fill('test-only replacement passphrase 493');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Your password has been updated',
  );
  expect(new URL(page.url()).hash).toBe('');
  await page.goto('/account');
  await expect(
    page.getByRole('heading', { name: 'Sign in to continue' }),
  ).toBeVisible();
  await login(page, address, 'test-only replacement passphrase 493');
});

test('admin can create and deactivate staff with confirmation; unscoped staff cannot access reports', async ({
  page,
}) => {
  const address = email();
  await login(page, 'admin@example.test', 'test-only administrator passphrase');
  // Staff tools live only on the dashboard; the account page links there.
  await page.getByRole('link', { name: 'Manage staff', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?tab=staff$/);
  await page.getByLabel('Staff name', { exact: true }).fill('Test Authority');
  await page.getByLabel('Staff email', { exact: true }).fill(address);
  await page.getByLabel('Initial password', { exact: true }).fill(password);
  await page
    .getByRole('button', { name: 'Create authority account', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText(
    'Authority account created',
  );
  await page
    .getByRole('button', { name: `Deactivate ${address}`, exact: true })
    .click();
  await expect(
    page.getByRole('group', { name: 'Confirm account access change' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'Confirm account access change' }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: `Deactivate ${address}`, exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Confirm change', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: `Activate ${address}`, exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: `Activate ${address}`, exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Confirm change', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: `Deactivate ${address}`, exact: true }),
  ).toBeVisible();
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await login(page, address);
  await expect(
    page.getByRole('heading', { name: 'Your authority access' }),
  ).toBeVisible();
  await expect(
    page.getByText(/No department or ward is assigned yet/),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Account management' }),
  ).toHaveCount(0);
  const scan = await scanAccessibility(page);
  expect(scan.violations).toEqual([]);
  // Without jurisdiction the dashboard explains the setup step instead of
  // requesting a queue the API will refuse.
  await page.goto('/dashboard');
  await expect(
    page.getByRole('heading', { name: 'Waiting for your jurisdiction' }),
  ).toBeVisible();
  await expect(page.locator('.form-error')).toHaveCount(0);
});
