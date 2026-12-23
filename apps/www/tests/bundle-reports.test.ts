import { expect, test } from 'vitest';

import { formatAssetReport, formatClientReport } from '../scripts/bundle-reports';

test('keeps module versions, query parameters and zero sizes in path order', () => {
  expect(
    formatClientReport(`
static/home.Ab12Cd34.js:
  src/home.astro?type=script&index=1: { rendered: 0 }
  src/home.astro?type=script&index=0: { rendered: 42 }
  node_modules/pkg@2/index.js: { rendered: 17 }
  node_modules/pkg@1/index.js: { rendered: 19 }
static/buy.Ef56Gh78.js:
  src/buy.ts: { rendered: 123 }
`)
  ).toMatchInlineSnapshot(`
    "buy.js:
      src/buy.ts: 123
    home.js:
      node_modules/pkg@1/index.js: 19
      node_modules/pkg@2/index.js: 17
      src/home.astro?type=script&index=0: 42
      src/home.astro?type=script&index=1: 0
    "
  `);
});

test('a new hash and size change only the affected row in each report', () => {
  const reports = (hash: string, bytes: number) => {
    const sizes = { bytes, brotli: undefined, gzip: undefined };
    const file = `static/buy.${hash}.js`;
    return [
      formatAssetReport([
        ['static/home.Ab12Cd34.js', { bytes: 20, brotli: undefined, gzip: undefined }],
        [file, sizes]
      ]),
      formatClientReport(`
static/home.Ab12Cd34.js:
  src/home.ts: { rendered: 20 }
${file}:
  src/buy.ts: { rendered: ${bytes} }
`)
    ];
  };
  expect(reports('Ef56Gh78', 30)).toEqual(
    reports('Ab12Cd34', 10).map((report) => report.replace('10', '30'))
  );
});

test('rejects duplicate keys after dropping hashes in both reports', () => {
  const sizes = { bytes: 0, brotli: undefined, gzip: undefined };
  expect(() =>
    formatAssetReport([
      ['static/home.Ab12Cd34.css', sizes],
      ['static/home.Ef56Gh78.css', sizes]
    ])
  ).toThrow('Duplicate bundle report key: home.css');
  expect(() =>
    formatClientReport(`
static/home.Ab12Cd34.js: {}
static/home.Ef56Gh78.js: {}
`)
  ).toThrow('Duplicate bundle report key: home.js');
});
