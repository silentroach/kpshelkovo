import { defineConfig, devices } from '@playwright/test';

const port = 14337;
const baseURL = `http://localhost:${port}`;

// Use the real SDK and a build with PUBLIC_YANDEX_MAPS_API_KEY valid for localhost.
export default defineConfig({
  testDir: './tests',
  testMatch: 'place-map-attribution.browser.spec.ts',
  workers: 1,
  use: { ...devices['iPhone 13'], browserName: 'webkit', baseURL },
  webServer: {
    command: `pnpm exec astro build && pnpm exec astro preview --host localhost --port ${port}`,
    env: { ASTRO_PREVIEW_BACKGROUND: '0' },
    url: baseURL,
    timeout: 180_000
  }
});
