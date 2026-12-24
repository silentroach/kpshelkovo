import { randomUUIDv7 } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { readSavedParcels } from '@shelkovo/parcels/read';
import { PARCEL_PARTS } from '@shelkovo/parcels/schema';

import { ownershipParcels } from './ownership-parcels.ts';

const records = await readSavedParcels(resolve(import.meta.dirname, '../../../data/parcels'));
for (const part of PARCEL_PARTS) {
  if (!records.some(({ path }) => path.startsWith(`${part}/`))) {
    throw new Error(`Missing parcel records for ${part}`);
  }
}
const parcels = ownershipParcels(records.map(({ data }) => data));
const directory = resolve(import.meta.dirname, '../src/generated');
await mkdir(directory, { recursive: true });
// Сборка, тесты и проверка типов могут идти одновременно.
const temporary = resolve(directory, `${randomUUIDv7()}.tmp`);
await writeFile(temporary, JSON.stringify(parcels));
await rename(temporary, resolve(directory, 'parcels.json'));
