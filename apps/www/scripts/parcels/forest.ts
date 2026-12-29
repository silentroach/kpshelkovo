import { copyFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { runnerImport } from 'vite';

const source = join(import.meta.dirname, 'forest');
// Load the same ?raw sources and @ imports as the catalog, without starting a server.
const { module: review } = await runnerImport<typeof import('./forest/data.ts')>(
  join(source, 'data.ts'),
  { configFile: false, resolve: { alias: { '@': resolve(source, '../../../src') } } }
);
const data = await review.mapData(process.argv.slice(2));
const output = await mkdtemp(join(tmpdir(), 'parcel-forest-'));
await Promise.all([
  copyFile(join(source, 'index.html'), join(output, 'index.html')),
  copyFile(join(source, 'map.js'), join(output, 'map.js')),
  writeFile(join(output, 'data.js'), `const layers = ${JSON.stringify(data)};`)
]);
console.log(pathToFileURL(join(output, 'index.html')).href);
