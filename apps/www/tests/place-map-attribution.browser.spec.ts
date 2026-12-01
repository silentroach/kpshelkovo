import { expect, test, type Locator } from '@playwright/test';

const bounds = (locator: Locator) =>
  locator.evaluate((node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    return { left, right, top, bottom };
  });

for (const width of [320, 390, 512, 1024]) {
  test(`map credits stay at the bottom and remain clickable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/map/');
    const map = page.getByTestId('place-map');
    const button = map.getByRole('button', { name: 'Яндекс Карты' });
    const terms = map.getByRole('link', { name: /^Условия/ });
    const logo = map.locator('.ymaps3--map-copyrights__logo');
    const osm = map.getByRole('link', { name: 'OpenStreetMap' });
    const layers = map.getByRole('button', { name: 'Слои' });
    const infrastructure = map.getByRole('checkbox', { name: 'Инфраструктура' });

    await expect(button).toBeVisible();
    await expect(osm).toHaveCount(0);
    for (const showRoads of [false, true]) {
      if (showRoads) {
        await layers.click();
        await infrastructure.check();
        await layers.click();
        await expect(osm).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
      }
      const targets = showRoads ? [button, terms, logo, osm] : [button, terms, logo];
      await expect(map.getByText(/©\s*Яндекс/)).toBeInViewport({ ratio: 1 });
      for (const target of targets) {
        await expect(target).toBeInViewport({ ratio: 1 });
        await target.click({ trial: true });
      }
      const [action, ...links] = await Promise.all(targets.map(bounds));
      for (const link of links) {
        expect(link.right <= action.left || link.bottom <= action.top).toBe(true);
      }
      // Allow the native edge inset plus one credit line when roads are visible.
      expect((await bounds(map)).bottom - (await bounds(logo)).bottom).toBeLessThanOrEqual(
        showRoads ? 48 : 20
      );
    }

    await layers.click();
    await infrastructure.uncheck();
    await expect(osm).toHaveCount(0);
  });
}
