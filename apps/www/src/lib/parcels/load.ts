import { getCollection } from 'astro:content';

import listingsYaml from '@/data/parcel-sources/listings.yaml?raw';

import { resolveParcelListings } from './listings.ts';
import { mapRawParcel } from './mapper.ts';
import type { ParcelEntry, Parcel, ParcelsDataset } from './types';

export const buildParcelsDataset = (
  entries: readonly ParcelEntry[],
  yaml = '[]'
): ParcelsDataset => {
  const parcels = entries.map(mapRawParcel).sort((a, b) => a.code.localeCompare(b.code));
  const byCode = new Map<string, Parcel>();
  const byCadastralNumber = new Map<string, Parcel>();

  for (const parcel of parcels) {
    for (const code of [parcel.code, ...parcel.aliases]) {
      const previous = byCode.get(code);
      if (previous) {
        throw new Error(
          `parcel code "${code}" conflicts between "${previous.code}" and "${parcel.code}"`
        );
      }
      byCode.set(code, parcel);
    }

    for (const part of parcel.cadastralParts) {
      const previous = byCadastralNumber.get(part.cadastralNumber);
      if (previous) {
        throw new Error(
          `parcel cadastral number "${part.cadastralNumber}" conflicts between "${previous.code}" and "${parcel.code}"`
        );
      }
      byCadastralNumber.set(part.cadastralNumber, parcel);
    }
  }

  return { parcels, byCode, byCadastralNumber, listings: resolveParcelListings(yaml, entries) };
};

let cache: Promise<ParcelsDataset> | undefined;

export const loadParcelsData = (): Promise<ParcelsDataset> =>
  (cache ??= getCollection('parcels').then((entries: readonly ParcelEntry[]) =>
    buildParcelsDataset(entries, listingsYaml)
  ));
