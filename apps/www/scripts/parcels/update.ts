import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { readSavedParcels } from '@shelkovo/parcels/read';

import { mapGenplanSnapshot } from '../../src/lib/parcels/genplan-mapper.ts';
import { parseGenplanPage } from '../../src/lib/parcels/genplan-page.ts';
import { resolveParcelListings } from '../../src/lib/parcels/listings.ts';
import { mapRawParcel } from '../../src/lib/parcels/mapper.ts';
import { transferGenplanHistory } from '../../src/lib/parcels/publication-genplan.ts';
import { readPublications, writePublications } from '../../src/lib/parcels/publication-mapper.ts';
import { reconcilePublications } from '../../src/lib/parcels/publication-registry.ts';
import { observationDate } from '../../src/lib/parcels/publication-schema.ts';
import type { PublicationRecord } from '../../src/lib/parcels/publication-types.ts';
import { reconcileParcels } from '../../src/lib/parcels/reconcile.ts';
import { PARCEL_PARTS } from '../../src/lib/parcels/schema.ts';
import type { GenplanSnapshots } from '../../src/lib/parcels/source-types.ts';
import {
  readGenplanSnapshots,
  readNspdSnapshot,
  readParcelMatches
} from '../../src/lib/parcels/sources.ts';
import { writeAtomic, writeParcelUpdate } from '../../src/lib/parcels/update-files.ts';
import { formatParcelUpdate } from '../../src/lib/parcels/update-report.ts';
import type { ParcelUpdate, SavedParcel } from '../../src/lib/parcels/update-types.ts';

const sourceDir = fileURLToPath(new URL('../../src/data/parcel-sources/', import.meta.url));
const recordsDir = resolve(import.meta.dirname, '../../../../data/parcels');
const pages = {
  shr: 'https://genplan.zmotech.ru/shelkovo-river/',
  shf: 'https://genplan.zmotech.ru/shelkovo-forest/',
  shp: 'https://genplan.zmotech.ru/shelkovo-park/',
  shv: 'https://genplan.zmotech.ru/shelkovo-village/'
} as const;

const acquireGenplans = async (): Promise<GenplanSnapshots> =>
  new Map(
    await Promise.all(
      PARCEL_PARTS.map(async (part) => {
        const page = pages[part];
        const response = await fetch(page, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) {
          throw new Error(`${page}: HTTP ${response.status}`);
        }
        const html = await response.text();
        const capturedAt = new Date().toISOString();
        return [part, parseGenplanPage(html, part, page, capturedAt)] as const;
      })
    )
  );

const writeIfChanged = async (file: string, text: string): Promise<void> => {
  const previous = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return;
    }
    throw error;
  });
  if (previous !== text) {
    await writeAtomic(file, text);
  }
};

const historyFile = `${sourceDir}/price-history.yaml`;
const loadHistory = async () => readPublications(await readFile(historyFile, 'utf8'));

const prepareHistory = async (
  records: readonly SavedParcel[],
  previous: readonly PublicationRecord[],
  options: { readonly on?: string; readonly changes?: ParcelUpdate }
): Promise<string> => {
  const listings = resolveParcelListings(
    await readFile(`${sourceDir}/listings.yaml`, 'utf8'),
    records
  );
  const parcels = records.map(({ path, data, body }) =>
    mapRawParcel({ id: path.slice(0, -3), data, body })
  );
  const result = reconcilePublications(previous, { parcels, listings }, options);
  console.log(`Price histories: ${result.records.length}`);
  return writePublications(result.records);
};

const main = async (): Promise<void> => {
  const { positionals, values } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: { snapshot: { type: 'string' }, on: { type: 'string' } }
  });
  const [mode, ...extra] = positionals;
  const directory = values.snapshot;
  if (mode === 'listings' && !extra.length && directory === undefined && values.on) {
    const on = observationDate.parse(values.on);
    const text = await prepareHistory(await readSavedParcels(recordsDir), await loadHistory(), {
      on
    });
    await writeIfChanged(historyFile, text);
    return;
  }
  if (
    values.on !== undefined ||
    (mode !== 'genplans' && mode !== 'nspd') ||
    extra.length > 0 ||
    directory === '' ||
    (mode === 'nspd' && !directory)
  ) {
    throw new Error(
      'Usage: pnpm parcels:update genplans [--snapshot <directory>] | nspd --snapshot <directory> | listings --on YYYY-MM-DD'
    );
  }
  const input = directory ? resolve(process.cwd(), directory) : undefined;
  const genplans =
    mode === 'genplans'
      ? input
        ? await readGenplanSnapshots(input)
        : await acquireGenplans()
      : await readGenplanSnapshots(sourceDir);
  const nspd = mode === 'nspd' ? await readNspdSnapshot(input!) : await readNspdSnapshot(sourceDir);
  const matches = await readParcelMatches(sourceDir);
  const previous = await readSavedParcels(recordsDir);
  const acceptedFiles =
    mode === 'genplans'
      ? (await readdir(`${sourceDir}/genplans`)).filter((file) => file.endsWith('.json'))
      : [];
  if (acceptedFiles.length !== 0 && acceptedFiles.length !== PARCEL_PARTS.length) {
    throw new Error(
      'incomplete accepted genplan batch; restore the source files and records from Git'
    );
  }
  const acceptedGenplans =
    mode === 'genplans' && acceptedFiles.length ? await readGenplanSnapshots(sourceDir) : undefined;
  if (acceptedGenplans) {
    for (const part of PARCEL_PARTS) {
      const old = acceptedGenplans.get(part);
      const next = genplans.get(part);
      if (old && next && Date.parse(next.capturedAt) < Date.parse(old.capturedAt)) {
        throw new Error(
          `${part}: snapshot ${next.capturedAt} predates accepted ${old.capturedAt}; use Git to roll back`
        );
      }
    }
  }
  if (mode === 'nspd') {
    const accepted = await readNspdSnapshot(sourceDir);
    if (nspd.metadata.capturedOn < accepted.metadata.capturedOn) {
      throw new Error('cadastral snapshot predates the accepted snapshot; use Git to roll back');
    }
    if (
      !nspd.metadata.response.coverageVerified &&
      ((await readFile(`${input}/nspd.ndjson`, 'utf8')) !==
        (await readFile(`${sourceDir}/nspd.ndjson`, 'utf8')) ||
        (await readFile(`${input}/nspd.json`, 'utf8')) !==
          (await readFile(`${sourceDir}/nspd.json`, 'utf8')))
    ) {
      throw new Error('verify the new cadastral response coverage before accepting deletions');
    }
  }

  const mapped = PARCEL_PARTS.map((part) => {
    const snapshot = genplans.get(part);
    if (!snapshot) {
      throw new Error(`missing genplan ${part}`);
    }
    return mapGenplanSnapshot(snapshot);
  });
  const changes = reconcileParcels(mapped, nspd, matches, previous);
  const restored = transferGenplanHistory(await loadHistory(), previous, changes);
  const update = { ...changes, records: restored.records };
  // Validate the complete result before touching any accepted file.
  const history = await prepareHistory(update.records, restored.publications, {
    changes: update
  });
  console.log(formatParcelUpdate(update, nspd));
  if (mode === 'genplans') {
    for (const part of PARCEL_PARTS) {
      const file = `${sourceDir}/genplans/${part}.json`;
      const text = `${JSON.stringify(genplans.get(part), undefined, 2)}\n`;
      await writeIfChanged(file, text);
    }
  } else {
    for (const file of ['nspd.json', 'nspd.ndjson']) {
      const text = await readFile(`${input}/${file}`, 'utf8');
      await writeIfChanged(`${sourceDir}/${file}`, text);
    }
  }
  await writeParcelUpdate(recordsDir, update);
  await writeIfChanged(historyFile, history);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
