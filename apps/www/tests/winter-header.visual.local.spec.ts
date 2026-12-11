import { expect, test } from '@playwright/test';

import { waitForVisualPaint } from './config/visual-content';

for (const width of [320, 390, 895, 896, 1440]) {
  for (const backdrop of ['day', 'night']) {
    test(`winter header over the ${backdrop} panorama at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 600 });
      await page.goto(`/${backdrop}/`);
      await page.locator('.fixture-panorama').evaluate((image: HTMLImageElement) => image.decode());
      await waitForVisualPaint(page);

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const header = page.locator('header[data-winter-header]');
      await expect(header).toHaveScreenshot(`winter-header-${backdrop}-${width}.png`);
    });
  }
}

test('winter header on an inner page at 390px and 200% text size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await waitForVisualPaint(page);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const header = page.locator('header[data-winter-header]');
  await expect(header).toHaveScreenshot('winter-header-plain-390-text-200.png');
});
