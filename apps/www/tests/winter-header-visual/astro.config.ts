import { fileURLToPath } from 'node:url';

import { createVisualFixtureAstroConfig } from '../config/astro-visual-fixture';

const config = createVisualFixtureAstroConfig();
config.vite.resolve.alias = {
  '@/lib/status/load': fileURLToPath(
    new URL('../site-menu-motion-visual/src/status-fixture.ts', import.meta.url)
  ),
  '@': config.vite.resolve.alias['@']
};
export default config;
