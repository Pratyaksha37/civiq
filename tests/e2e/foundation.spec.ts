import { expect, test } from '@playwright/test';
import { scanAccessibility, waitForSettledMotion } from './accessibility';

test('shows honest development status and supports keyboard navigation', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page).toHaveTitle(/Civiq/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Spotted a problem',
  );
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  await page.locator('#service-status > summary').click();
  await expect(
    page.getByRole('heading', { name: 'Civiq service' }),
  ).toBeVisible();
  await expect(page.getByRole('status').getByText('Connected')).toHaveCount(2);
  const refresh = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/' &&
      (response.headers()['content-type'] ?? '').includes('text/x-component'),
  );
  await page.getByRole('button', { name: 'Check services again' }).click();
  await (await refresh).finished();
  await expect(
    page.getByRole('button', { name: 'Check services again' }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page).toHaveTitle(/Civiq/);
  expect(errors).toEqual([]);
  await waitForSettledMotion(page);
  // The headline is the largest content on the page: it must never wait for
  // JavaScript to become visible.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
    'opacity',
    '1',
  );
  const accessibility = await scanAccessibility(page);
  expect(accessibility.violations).toEqual([]);
  await page.locator('#service-status > summary').click();
  await page.getByRole('heading', { level: 1 }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath('home-light.png'),
    fullPage: true,
    scale: 'css',
  });
});

test('supports dark mode without horizontal overflow', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(
    await page
      .locator('body')
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe('rgb(23, 17, 14)');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const accessibility = await scanAccessibility(page);
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath('home-dark.png'),
    fullPage: true,
    scale: 'css',
  });
});

test('unknown pages have a working route home', async ({ page }) => {
  const response = await page.goto('/missing-page');
  expect(response?.status()).toBe(404);
  await page.getByRole('link', { name: 'Return to Civiq' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Spotted a problem',
  );
});

test('inner pages ease in and the workspace indicator follows navigation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/report');
  await waitForSettledMotion(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'What needs attention?' }),
  ).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Civiq workspace' });
  await expect(nav).toHaveClass(/seg-ready/);
  const indicatorOver = (name: string) =>
    nav.evaluate((element, label) => {
      const pill = element
        .querySelector('.seg-indicator')!
        .getBoundingClientRect();
      const link = [...element.querySelectorAll('a')]
        .find((a) => a.textContent?.trim() === label)!
        .getBoundingClientRect();
      return (
        Math.abs(pill.left - link.left) < 2 &&
        Math.abs(pill.width - link.width) < 2
      );
    }, name);
  await expect.poll(() => indicatorOver('Report an issue')).toBe(true);

  // The shell persists across client navigation, so the pill glides over.
  await nav.getByRole('link', { name: 'Explore reports' }).click();
  await expect(page).toHaveURL(/\/issues$/);
  await expect.poll(() => indicatorOver('Explore reports')).toBe(true);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Explore reports' }),
  ).toBeVisible();

  const accessibility = await scanAccessibility(page);
  expect(accessibility.violations).toEqual([]);
  expect(errors).toEqual([]);
});
