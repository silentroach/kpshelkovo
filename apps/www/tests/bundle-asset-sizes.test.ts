import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { expect, onTestFinished, test } from 'vitest';

import { readBundleAssetSizes } from '../scripts/bundle-asset-sizes';
import { formatAssetReport } from '../scripts/bundle-reports';

const temporaryAsset = async (): Promise<URL> => {
  const directory = await mkdtemp(join(tmpdir(), 'bundle-asset-sizes-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  return pathToFileURL(join(directory, 'asset.js'));
};

test('reports only compressed variants that exist, keeping the original size', async () => {
  const url = await temporaryAsset();
  await writeFile(url, Buffer.alloc(110));
  const reports = [];
  for (const extensions of [[], ['br'], ['gz'], ['br', 'gz']]) {
    await Promise.all(
      ['br', 'gz'].map(async (extension) => {
        const variant = new URL(`${url}.${extension}`);
        await rm(variant, { force: true });
        if (extensions.includes(extension)) {
          await writeFile(variant, Buffer.alloc(extension === 'br' ? 76 : 90));
        }
      })
    );
    reports.push([
      `static/file-${reports.length}.A_b-1234.css`,
      await readBundleAssetSizes(url)
    ] as const);
  }

  expect(formatAssetReport(reports)).toMatchInlineSnapshot(`
    "file-0.css:
      bytes: { raw: 110 }
    file-1.css:
      bytes: { raw: 110, brotli: 76 }
    file-2.css:
      bytes: { raw: 110, gzip: 90 }
    file-3.css:
      bytes: { raw: 110, brotli: 76, gzip: 90 }
    "
  `);
});

test('does not ignore a missing original', async () => {
  const url = await temporaryAsset();
  await expect(readBundleAssetSizes(url)).rejects.toMatchObject({ code: 'ENOENT' });
});

test.each(['br', 'gz'])('does not ignore non-ENOENT errors for .%s', async (extension) => {
  const url = await temporaryAsset();
  await writeFile(url, 'original');
  await symlink(new URL(`${url}/child`), new URL(`${url}.${extension}`));

  await expect(readBundleAssetSizes(url)).rejects.toMatchObject({ code: 'ENOTDIR' });
});
