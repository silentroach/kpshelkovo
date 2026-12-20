import { expect, test } from '@playwright/test';

for (const javaScriptEnabled of [true, false]) {
  test.describe(`regulation scenarios, JavaScript: ${String(javaScriptEnabled)}`, () => {
    test.use({ javaScriptEnabled, viewport: { width: 360, height: 800 } });

    test('keeps focus and exposes the current result when toggling by keyboard', async ({
      page
    }) => {
      await page.goto('/815/regulation/bullshit/');
      const controls = page.getByRole('main').getByRole('checkbox');
      const result = page.getByRole('main').getByRole('status');
      const total = result.locator('#rate');
      const difference = result.locator('#difference');
      const baseline = result.locator('b');
      await expect(total).toContainText('902,07');
      await expect(difference).toBeHidden();
      await expect(baseline).toBeHidden();
      const rates = ['589,20', '549,20', '442,95', '389,84'];
      await expect(controls).toHaveCount(rates.length);
      for (const [index, rate] of rates.entries()) {
        const control = controls.nth(index);
        const original = await control.getAttribute('aria-describedby');
        await control.focus();
        await page.keyboard.press('Space');
        await expect(control).toBeFocused();
        await expect(control).not.toBeChecked();
        await expect(total).toContainText(javaScriptEnabled ? rate : '902,07');
        await expect(difference).toBeVisible({ visible: javaScriptEnabled });
        await expect(baseline).toBeVisible({ visible: javaScriptEnabled });
        if (javaScriptEnabled) {
          const current = await control.getAttribute('aria-describedby');
          expect(current).not.toBe(original);
          await expect(page.locator(`[id="${current}"]`)).toBeVisible();
        }
      }
      if (javaScriptEnabled) {
        await expect(difference).toContainText('−512,23');
        await expect(baseline).toContainText('902,07');
      }
      for (const index of [2, 0, 3, 1]) {
        await controls.nth(index).check();
      }
      await expect(total).toContainText('902,07');
      await expect(difference).toBeHidden();
      await expect(baseline).toBeHidden();
    });

    test('opens explanations without changing the selection or clipping the text', async ({
      page
    }) => {
      await page.goto('/815/regulation/bullshit/');
      const main = page.getByRole('main');
      const summaries = main.locator('details > summary');
      await expect(summaries).toHaveCount(6);
      for (const summary of await summaries.all()) {
        await summary.press('Enter');
        const details = main.locator('details[open]');
        await expect(details.locator('a').first()).toBeVisible();
        expect(await details.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        await summary.press('Enter');
      }
      await expect(main.getByRole('checkbox', { checked: true })).toHaveCount(4);
    });
  });
}
