import { createVisualFixturePlaywrightConfig } from './tests/config/playwright-visual-fixture';

export default createVisualFixturePlaywrightConfig({
  testMatch: 'ui-components.visual.local.spec.ts',
  port: 4341,
  viewport: { width: 1280, height: 900 },
  command: 'pnpm run test:visual:ui-components:serve',
  testTimeout: 30_000,
  serverTimeout: 120_000
});
