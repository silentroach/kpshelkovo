import { createVisualFixturePlaywrightConfig } from './tests/config/playwright-visual-fixture';

export default createVisualFixturePlaywrightConfig({
  testMatch: 'winter-header.visual.local.spec.ts',
  port: 4340,
  viewport: { width: 1440, height: 600 },
  command: 'pnpm run test:visual:winter-header:serve',
  testTimeout: 60_000,
  serverTimeout: 120_000
});
