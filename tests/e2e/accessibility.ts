import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/**
 * GSAP fades content in on every page. Contrast must be judged on the settled
 * page, so wait until no element is part-way through a fade: each is either
 * fully opaque or still hidden awaiting its scroll trigger (axe skips hidden
 * elements). GSAP writes opacity inline, so only those elements are checked.
 * The page must stay settled for 300ms, because an async update (a form
 * result, fetched data) can start a new fade just after a quiet moment.
 */
export async function waitForSettledMotion(page: Page) {
  await page.waitForFunction(
    () => {
      // Decorative illustrations (aria-hidden) loop by design; only content
      // has to finish its entrance.
      const settled = [
        ...document.querySelectorAll<Element>('[style*="opacity"]'),
      ]
        .filter((element) => !element.closest('[aria-hidden="true"]'))
        .every((element) => {
          const style = getComputedStyle(element);
          return style.visibility === 'hidden' || style.opacity === '1';
        });
      const state = window as typeof window & {
        __settledSince?: number | undefined;
      };
      if (!settled) {
        state.__settledSince = undefined;
        return false;
      }
      state.__settledSince ??= performance.now();
      return performance.now() - state.__settledSince >= 300;
    },
    undefined,
    { polling: 50 },
  );
}

/** WCAG 2.1 A/AA scan of the settled page. */
export async function scanAccessibility(page: Page) {
  await waitForSettledMotion(page);
  return new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
}
