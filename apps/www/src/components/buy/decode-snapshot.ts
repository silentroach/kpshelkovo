import type { CheckpointDistance } from '@/lib/parcels/offer-types';

import type { BuySnapshot, BuySummary } from './types';

export const decodeSnapshot = (snapshot: BuySnapshot): readonly BuySummary[] =>
  snapshot.rows.map((row) => {
    let open: CheckpointDistance | undefined;
    let closed: CheckpointDistance | undefined;
    for (const [key, meters] of Object.entries(row.checkpoints)) {
      const gate = snapshot.checkpoints[key];
      if (!gate) {
        throw new Error(`Unknown checkpoint: ${key}`);
      }
      const distance = { slug: `${key}-checkpoint`, name: gate.name, meters };
      if (gate.open) {
        open = distance;
      } else {
        closed = distance;
      }
    }
    const { parcel, offer, comparison, scheme } = row;
    const house = offer.house && { areaM2: offer.house.area };
    const prefix = parcel.code.slice(0, 4);
    return {
      parcel: {
        code: parcel.code,
        part: parcel.part,
        features: parcel.features,
        aliases: parcel.aliases ?? [],
        areaM2: parcel.area,
        cadastralNumbers: parcel.cadastral.split(',')
      },
      offer:
        offer.source === 'private'
          ? { ...offer, house }
          : {
              ...offer,
              house,
              lastChange: offer.lastChange && {
                previousOn: offer.lastChange[0],
                amount: offer.lastChange[1],
                percent: offer.lastChange[2]
              }
            },
      scheme: {
        rings: scheme.rings,
        sharedBoundaryM: scheme.sharedBoundary,
        soldCount: scheme.soldCount,
        neighborCount: scheme.neighbors
      },
      unitPrice: row.unitPrice,
      comparison: comparison && {
        ...comparison,
        codes: comparison.codes.map((number) => prefix + number)
      },
      checkpoints: { open, closed }
    };
  });
