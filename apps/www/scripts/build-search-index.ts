import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import * as pagefind from 'pagefind';

import { parcelNumber } from '../src/lib/parcels/designation.ts';
import { ParcelMapPublicSchema } from '../src/lib/parcels/map-public-schema.ts';
import { PARCEL_PARTS } from '../src/lib/parcels/schema.ts';
import { parcelCaption } from '../src/lib/search/parcel-caption.ts';

const site = resolve('dist/site');
const output = resolve(process.argv[2] ?? 'dist/site/search');
const failOnErrors = (errors: readonly string[]): void => {
  if (errors.length) {
    throw new Error(errors.join('\n'));
  }
};

try {
  const parcels = (
    await Promise.all(
      PARCEL_PARTS.map(async (part) => {
        const path = resolve(site, `map/data/parcels/${part}.json`);
        try {
          return ParcelMapPublicSchema.parse(JSON.parse(await readFile(path, 'utf8')));
        } catch (error) {
          throw new Error(`Invalid parcel map data: ${path}`, { cause: error });
        }
      })
    )
  )
    .flat()
    .sort((a, b) => a.code.localeCompare(b.code));
  const codes = new Set<string>();
  for (const parcel of parcels) {
    for (const code of [parcel.code, ...(parcel.aliases ?? [])]) {
      if (codes.has(code)) {
        throw new Error(`Duplicate parcel designation: ${code}`);
      }
      codes.add(code);
    }
  }

  const created = await pagefind.createIndex({ rootSelector: '[data-pagefind-root]' });
  failOnErrors(created.errors);
  if (!created.index) {
    throw new Error('Pagefind did not create an index');
  }
  const index = created.index;
  const directory = await index.addDirectory({ path: site });
  failOnErrors(directory.errors);
  if (!directory.page_count) {
    throw new Error('Pagefind did not index HTML pages');
  }

  for (const parcel of parcels) {
    const aliases = parcel.aliases ?? [];
    // Pagefind индексирует даже meta с нулевым весом. Фильтры приходят с результатом
    // и не добавляют в полнотекстовый индекс цены, площади и слова из подписи.
    const caption = parcelCaption(parcel);
    const filters: Record<string, string[]> = { section: ['parcels'] };
    if (caption) {
      filters.parcelCaption = [caption];
    }
    const record = await index.addCustomRecord({
      url: `/map/?p=${parcel.code}`,
      content: [parcel.code, ...aliases].flatMap((code) => [code, parcelNumber(code)]).join(' '),
      language: 'ru',
      filters,
      meta: {
        title: parcel.code,
        sectionId: 'parcels',
        part: parcel.part,
        aliases: aliases.join(',')
      }
    });
    failOnErrors(record.errors);
  }

  failOnErrors((await index.writeFiles({ outputPath: output })).errors);
  console.info(
    `Indexed ${directory.page_count} HTML pages and ${parcels.length} parcels at ${output}`
  );
} finally {
  await pagefind.close();
}
