import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { scanAccessibility } from './accessibility';

// Functional journeys run with reduced motion: they test behavior, not
// animation, and secondary browser windows can stall animation frames in CI.
// Motion itself is covered by foundation.spec.ts with motion enabled.
test.use({ reducedMotion: 'reduce' });

const tileFixture = sharp({
  create: { width: 256, height: 256, channels: 3, background: '#dce1d6' },
})
  .png()
  .toBuffer();
const origin = 'http://127.0.0.1:3100';
const password = 'test-only full lifecycle passphrase';
const fixture = async () => ({
  name: 'synthetic-evidence.png',
  mimeType: 'image/png',
  buffer: await sharp({
    create: { width: 80, height: 60, channels: 3, background: '#507c40' },
  })
    .png()
    .toBuffer(),
});
type Login = { csrfToken: string; user: { id: string } };
async function api(
  context: BrowserContext,
  route: string,
  body: object,
  csrf?: string,
  method: 'POST' | 'PATCH' = 'POST',
) {
  const response = await context.request.fetch(`${origin}/api/v1/${route}`, {
    method,
    headers: {
      Origin: origin,
      'X-Civiq-Request': '1',
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
    },
    data: body,
  });
  expect(response.ok(), `API ${route} returned ${response.status()}`).toBe(
    true,
  );
  return response.json();
}
async function login(
  context: BrowserContext,
  email: string,
  secret = password,
): Promise<Login> {
  return (await api(context, 'auth/login', { email, password: secret }))
    .data as Login;
}
async function createStaff(admin: BrowserContext, adminSession: Login) {
  const tag = randomUUID().slice(0, 8).toUpperCase();
  const department = (
    await api(
      admin,
      'admin/departments',
      {
        name: `Test Roads ${tag}`,
        code: `R_${tag}`,
        description: 'Synthetic browser-test jurisdiction',
      },
      adminSession.csrfToken,
    )
  ).data as { id: string };
  const ward = (
    await api(
      admin,
      'admin/wards',
      {
        name: `Test Ward ${tag}`,
        code: `W_${tag}`,
        description: 'Synthetic browser-test ward',
      },
      adminSession.csrfToken,
    )
  ).data as { id: string };
  const email = `staff-${tag.toLowerCase()}@example.test`;
  const user = (
    await api(
      admin,
      'admin/users',
      { name: `Test Staff ${tag}`, email, password },
      adminSession.csrfToken,
    )
  ).data.user as { id: string };
  await api(
    admin,
    `admin/users/${user.id}/scope`,
    { departmentId: department.id, wardIds: [ward.id] },
    adminSession.csrfToken,
    'PATCH',
  );
  return { email, id: user.id, departmentId: department.id, wardId: ward.id };
}
async function createReport(page: Page, guest: boolean, title: string) {
  await page.goto('/report');
  await expect(
    page
      .getByRole('status', { name: '' })
      .filter({ hasText: 'Checking your account' }),
  ).toHaveCount(0);
  if (guest) {
    await page
      .getByRole('button', { name: 'Continue as guest', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Restart guest report' }),
    ).toBeVisible();
  }
  await page.getByLabel('Short title', { exact: true }).fill(title);
  await page
    .getByLabel('What happened?', { exact: true })
    .fill(
      'A damaged public footpath is difficult to cross. Please inspect and repair it.',
    );
  await page
    .getByLabel('Address or landmark', { exact: true })
    .fill('Private precise operational landmark');
  await page.getByLabel('Longitude', { exact: true }).fill('82.987654');
  await page.getByLabel('Latitude', { exact: true }).fill('25.324567');
  await page
    .getByLabel('Issue photos', { exact: true })
    .setInputFiles(await fixture());
  await expect(
    page.getByText('Ready to attach', { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel(
      'I understand that the description and photos will be public and I have removed personal information.',
      { exact: true },
    )
    .check();
  await page
    .getByRole('button', { name: 'Submit report', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Report received.' }),
  ).toBeVisible();
  const publicId = await page.locator('.success-panel strong').innerText();
  const token = guest ? await page.locator('.tracking-secret').innerText() : '';
  await page
    .getByRole('link', { name: 'Track your report', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  return { publicId, token };
}
async function confirm(page: Page, label: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page
    .getByRole('group', { name: `Confirm ${label.toLowerCase()}`, exact: true })
    .getByRole('button', { name: 'Confirm change', exact: true })
    .click();
}
async function advance(page: Page, status: string, label: string) {
  await page.getByLabel('Next status', { exact: true }).selectOption(status);
  await page
    .getByLabel('Public update / repair description', { exact: true })
    .fill('Repair crew inspected and completed the required public work.');
  await confirm(page, 'Update status');
  await expect(page.locator('.issue-heading-meta .status-badge')).toHaveText(
    label,
  );
}

test('citizen report runs through assignment, repair, partial reopening, new evidence and confirmed closure', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const admin = await browser.newContext({ baseURL: origin });
  const staffContext = await browser.newContext({ baseURL: origin });
  try {
    const adminSession = await login(
      admin,
      'admin@example.test',
      'test-only administrator passphrase',
    );
    const staff = await createStaff(admin, adminSession);
    await login(staffContext, staff.email);
    const reporterEmail = `citizen-${randomUUID()}@example.test`;
    await api(page.context(), 'auth/register', {
      name: 'Test Lifecycle Reporter',
      email: reporterEmail,
      password,
    });
    await login(page.context(), reporterEmail);
    const title = `Browser lifecycle ${randomUUID().slice(0, 8)}`;
    const report = await createReport(page, false, title);
    const adminPage = await admin.newPage();
    await adminPage.goto(`/issues/${report.publicId}`);
    await adminPage
      .getByLabel('Department', { exact: true })
      .selectOption(staff.departmentId);
    await adminPage
      .getByLabel('Ward', { exact: true })
      .selectOption(staff.wardId);
    await adminPage
      .getByLabel('Authority staff', { exact: true })
      .selectOption(staff.id);
    await adminPage
      .getByLabel('Assignment reason', { exact: true })
      .fill('Route to the designated browser-test crew.');
    await confirm(adminPage, 'Save assignment');
    await expect(
      adminPage.locator('.issue-heading-meta .status-badge'),
    ).toHaveText('Assigned');
    const staffPage = await staffContext.newPage();
    await staffPage.goto(`/issues/${report.publicId}`);
    await advance(staffPage, 'IN_PROGRESS', 'In progress');
    await advance(staffPage, 'INSPECTED', 'Inspected');
    await staffPage
      .getByLabel('After-fix photos', { exact: true })
      .setInputFiles(await fixture());
    await expect(
      staffPage.getByText('Added to repair evidence', { exact: true }),
    ).toBeVisible();
    await advance(staffPage, 'FIXED_PENDING_CITIZEN', 'Ready to verify');
    await page.reload();
    await page
      .getByLabel('Your decision', { exact: true })
      .selectOption('PARTIAL');
    await page
      .getByLabel('Comment / reason', { exact: true })
      .fill('Debris still obstructs the footpath.');
    await page.getByLabel('Optional rating', { exact: true }).selectOption('2');
    await confirm(page, 'Submit verification');
    await expect(page.locator('.issue-heading-meta .status-badge')).toHaveText(
      'Reopened',
    );
    await staffPage.reload();
    await advance(staffPage, 'IN_PROGRESS', 'In progress');
    await advance(staffPage, 'INSPECTED', 'Inspected');
    await staffPage
      .getByLabel('After-fix photos', { exact: true })
      .setInputFiles(await fixture());
    await expect(
      staffPage.getByText('Added to repair evidence', { exact: true }),
    ).toBeVisible();
    await advance(staffPage, 'FIXED_PENDING_CITIZEN', 'Ready to verify');
    await page.reload();
    await page
      .getByLabel('Your decision', { exact: true })
      .selectOption('CONFIRMED');
    await page
      .getByLabel('Comment / reason', { exact: true })
      .fill('The footpath is now clear and repaired.');
    await page.getByLabel('Optional rating', { exact: true }).selectOption('5');
    await confirm(page, 'Submit verification');
    await expect(page.locator('.issue-heading-meta .status-badge')).toHaveText(
      'Citizen confirmed',
    );
    await expect(
      page.getByRole('heading', { name: 'Does the repair solve it?' }),
    ).toHaveCount(0);
    const scan = await scanAccessibility(page);
    expect(scan.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
    });
    await page.screenshot({
      path: testInfo.outputPath('confirmed-report.png'),
      scale: 'css',
      fullPage: true,
    });
    await adminPage.goto('/dashboard');
    await adminPage
      .getByRole('button', { name: 'Analytics', exact: true })
      .click();
    await expect(
      adminPage.getByText('Performance and geography', { exact: true }),
    ).toBeVisible();
    await expect(adminPage.getByText('Calculating metrics…')).toHaveCount(0);
    await expect(
      adminPage.getByRole('heading', { name: 'Current statuses', exact: true }),
    ).toBeVisible();
    await adminPage
      .getByRole('button', { name: 'Apply date window', exact: true })
      .click();
    await expect(adminPage.getByText('Calculating metrics…')).toHaveCount(0);
    await adminPage
      .getByRole('button', { name: 'Apply date window', exact: true })
      .click();
    await expect(adminPage.getByText('Calculating metrics…')).toHaveCount(0);
    await adminPage.route(
      'https://tile.openstreetmap.org/**',
      async (route) => {
        await route.fulfill({
          contentType: 'image/png',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: await tileFixture,
        });
      },
    );
    await adminPage
      .getByRole('button', { name: 'Show concentration map', exact: true })
      .click();
    await expect(adminPage.locator('.map-wrap')).toHaveAttribute(
      'data-map-ready',
      'true',
    );
    await expect(adminPage.locator('canvas.maplibregl-canvas')).toBeVisible();
    await expect(
      adminPage.getByText('Some map tiles could not load.', { exact: false }),
    ).toHaveCount(0);
    await adminPage.evaluate(() => {
      window.scrollTo(0, 0);
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
    });
    await adminPage.screenshot({
      path: testInfo.outputPath('admin-analytics.png'),
      scale: 'css',
      fullPage: true,
    });
    await adminPage.getByRole('button', { name: 'Audit', exact: true }).click();
    await expect(
      adminPage
        .getByRole('cell', { name: 'CITIZEN_VERIFIED', exact: true })
        .first(),
    ).toBeVisible();
  } finally {
    await admin.close();
    await staffContext.close();
  }
});

test('guest submission, private tracking, public privacy and jurisdiction forms work', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const title = `Guest report ${randomUUID().slice(0, 8)}`;
  const report = await createReport(page, true, title);
  await expect(
    page.getByText('Private precise operational landmark', { exact: false }),
  ).toBeVisible();
  const publicContext = await browser.newContext({ baseURL: origin });
  const admin = await browser.newContext({ baseURL: origin });
  try {
    const publicPage = await publicContext.newPage();
    await publicPage.goto(`/issues/${report.publicId}`);
    await expect(
      publicPage.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      publicPage.getByText('Private precise operational landmark', {
        exact: false,
      }),
    ).toHaveCount(0);
    await expect(
      publicPage.getByRole('button', { name: 'Unlock private tracking' }),
    ).toBeVisible();
    await publicPage.goto('/track');
    await publicPage
      .getByLabel('Report reference', { exact: true })
      .fill(report.publicId);
    await publicPage
      .getByLabel('Private guest key (optional)', { exact: true })
      .fill(report.token);
    await publicPage
      .getByRole('button', { name: 'Track report', exact: true })
      .click();
    await expect(
      publicPage.getByText('Private precise operational landmark', {
        exact: false,
      }),
    ).toBeVisible();
    await login(
      admin,
      'admin@example.test',
      'test-only administrator passphrase',
    );
    const adminPage = await admin.newPage();
    await adminPage.goto('/dashboard');
    await adminPage
      .getByRole('button', { name: 'Jurisdiction', exact: true })
      .click();
    const tag = randomUUID().slice(0, 8).toUpperCase();
    await adminPage
      .getByLabel('Name', { exact: true })
      .first()
      .fill(`UI Department ${tag}`);
    await adminPage
      .getByLabel('Code', { exact: true })
      .first()
      .fill(`UI_${tag}`);
    await adminPage
      .getByLabel('Description', { exact: true })
      .first()
      .fill('Synthetic UI-created test department');
    await confirm(adminPage, 'Create department');
    await expect(
      adminPage.getByRole('button', {
        name: `Edit UI Department ${tag}`,
        exact: true,
      }),
    ).toBeVisible();
    await adminPage
      .getByRole('button', { name: `Edit UI Department ${tag}`, exact: true })
      .click();
    await adminPage
      .getByLabel('Name', { exact: true })
      .first()
      .fill(`Renamed UI Department ${tag}`);
    await confirm(adminPage, 'Save jurisdiction changes');
    await expect(
      adminPage.getByRole('button', {
        name: `Edit Renamed UI Department ${tag}`,
        exact: true,
      }),
    ).toBeVisible();
    await publicPage.goto('/issues');
    await publicPage.getByLabel('Search reports', { exact: true }).fill(title);
    await publicPage
      .getByRole('button', { name: 'Search', exact: true })
      .click();
    await expect(
      publicPage.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible();
    await publicPage
      .getByRole('button', { name: 'Search', exact: true })
      .click();
    await expect(publicPage.getByText('Loading reports…')).toHaveCount(0);
    await publicPage.route(
      'https://tile.openstreetmap.org/**',
      async (route) => {
        await route.fulfill({
          contentType: 'image/png',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: await tileFixture,
        });
      },
    );
    await publicPage
      .getByRole('button', { name: 'Show report map', exact: true })
      .click();
    await expect(publicPage.locator('.map-wrap')).toHaveAttribute(
      'data-map-ready',
      'true',
    );
    await expect(publicPage.locator('canvas.maplibregl-canvas')).toBeVisible();
    await expect(
      publicPage.getByText('Some map tiles could not load.', { exact: false }),
    ).toHaveCount(0);
    const scan = await scanAccessibility(publicPage);
    expect(scan.violations).toEqual([]);
  } finally {
    await publicContext.close();
    await admin.close();
  }
});
