import { readFile, readdir, writeFile } from 'node:fs/promises';

import { readBundleAssetSizes } from './bundle-asset-sizes.ts';
import { formatAssetReport, formatClientReport } from './bundle-reports.ts';

const workspace = new URL('../../../', import.meta.url);
const output = new URL('dist/www/static/', workspace);
const clientReport = new URL('docs/bundle/client.yaml', workspace);
const client = formatClientReport(await readFile(clientReport, 'utf8'));
const files = (await readdir(output, { recursive: true })).filter((file) =>
  /\.(?:js|css)$/.test(file)
);
const assets = await Promise.all(
  files.map(
    async (file) => [`static/${file}`, await readBundleAssetSizes(new URL(file, output))] as const
  )
);
const sizes = formatAssetReport(assets);

await writeFile(clientReport, client);
await writeFile(new URL('docs/bundle/assets.yaml', workspace), sizes);
console.info('Bundle reports: docs/bundle/{client,assets}.yaml; .cache/bundle/client.html');
