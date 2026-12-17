import { loadParcelsData } from '@/lib/parcels/load';
import { buildParcelOfferCatalog } from '@/lib/parcels/offer-catalog';
import { loadPlaces } from '@/lib/places/load';

import type { BuySummary } from './types';

const loadCatalog = async () => {
  const [parcels, places] = await Promise.all([loadParcelsData(), loadPlaces()]);
  return buildParcelOfferCatalog(parcels, places);
};

let catalog: ReturnType<typeof loadCatalog> | undefined;
export const getCatalog = () => (catalog ??= loadCatalog());

export const getBuyRows = async (): Promise<readonly BuySummary[]> =>
  (await getCatalog()).map(({ parcel, offer, scheme, unitPrice, checkpoints, comparison }) => ({
    parcel: {
      code: parcel.code,
      aliases: parcel.aliases,
      part: parcel.part,
      features: parcel.features,
      areaM2: parcel.areaM2,
      cadastralNumbers: parcel.cadastralParts.map((part) => part.cadastralNumber)
    },
    offer:
      offer.source === 'private'
        ? offer
        : {
            source: offer.source,
            price: offer.price,
            status: offer.status,
            secondarySale: offer.secondarySale,
            house: offer.house,
            lastChange: offer.lastChange
          },
    scheme: {
      rings: scheme.rings,
      sharedBoundaryM: scheme.sharedBoundaryM,
      soldCount: scheme.soldCount,
      neighborCount: scheme.neighbors.length
    },
    unitPrice,
    comparison,
    checkpoints
  }));
