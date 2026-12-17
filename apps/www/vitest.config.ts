/// <reference types="vitest/config" />

import { fileURLToPath } from 'node:url';

import { getViteConfig } from 'astro/config';

const visualTests = ['tests/**/*.visual.local.spec.ts'];
const searchQualityTests = ['tests/search-quality.test.ts'];
const domTests = [
  'src/compare/client/tests/**/*.test.ts',
  'src/compare/components/**/*.test.ts',
  'src/components/buy/tests/**/*.dom.test.ts',
  'src/components/places/tests/PlaceMap*.test.ts',
  'src/components/search/tests/**/*.test.ts',
  'src/lib/home/hero.dom.test.ts',
  'src/lib/home/status.dom.test.ts',
  'src/lib/home/tests/**/*.dom.test.ts',
  'src/lib/tests/sticky-table-headers.dom.test.ts',
  'src/lib/yandex-maps/tests/**/*.test.ts',
  'src/lib/status/timeline.dom.test.ts',
  'src/lib/status/tests/**/*.dom.test.ts',
  'src/lib/reglament/calculator-controller.test.ts',
  'src/scripts/tests/active-visit.test.ts',
  'src/scripts/tests/site-runtime.test.ts'
];

export default getViteConfig(
  {
    resolve: {
      alias: {
        // Font delivery is checked by real builds; markup tests stay offline.
        '@shelkovo/ui/Fonts.astro': fileURLToPath(
          new URL('./src/test/Fonts.astro', import.meta.url)
        )
      }
    },
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'node',
            environment: 'node',
            include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
            exclude: [...visualTests, ...searchQualityTests, ...domTests]
          }
        },
        {
          extends: true,
          resolve: {
            conditions: ['browser', 'default']
          },
          test: {
            name: 'dom',
            environment: 'happy-dom',
            include: domTests,
            exclude: [...visualTests, ...searchQualityTests],
            setupFiles: ['./vitest.dom.setup.ts']
          }
        }
      ]
    }
  },
  {
    integrations: [
      {
        name: 'offline-markup-fonts',
        hooks: {
          'astro:config:setup': ({ config }) => {
            config.fonts = [];
          }
        }
      }
    ]
  }
);
