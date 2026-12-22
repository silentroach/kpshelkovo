import { createHash } from 'node:crypto';

import { loadParcelsData } from '@/lib/parcels/load';
import { buildParcelOfferCatalog } from '@/lib/parcels/offer-catalog';
import { loadPlaces } from '@/lib/places/load';

import { decodeSnapshot } from './decode-snapshot';
import { roundHundredths, roundRings } from './rounding';
import { buySnapshotSchema } from './summary-schema';
import type { BuySnapshot, BuySummary } from './types';

const loadCatalog = async () => {
  const [parcels, places] = await Promise.all([loadParcelsData(), loadPlaces()]);
  return buildParcelOfferCatalog(parcels, places);
};

let catalog: ReturnType<typeof loadCatalog> | undefined;
export const getCatalog = () => (catalog ??= loadCatalog());

const buildBuySnapshot = async () => {
  const checkpoints: BuySnapshot['checkpoints'] = {};
  const distances = (gates: BuySummary['checkpoints']) => {
    const result: Record<string, number> = {};
    for (const status of ['open', 'closed'] as const) {
      const gate = gates[status];
      if (!gate) {
        continue;
      }
      const key = gate.slug.replace(/-checkpoint$/, '');
      checkpoints[key] ??= { name: gate.name, open: status === 'open' };
      result[key] = Math.round(gate.meters);
    }
    return result;
  };
  const summaries = (await getCatalog()).map(
    ({ parcel, offer, scheme, unitPrice, checkpoints: gates, comparison }) => ({
      parcel: {
        code: parcel.code,
        aliases: parcel.aliases.length ? parcel.aliases : undefined,
        part: parcel.part,
        features: parcel.features,
        area: parcel.areaM2,
        cadastral: parcel.cadastralParts.map((part) => part.cadastralNumber).join(',')
      },
      offer:
        offer.source === 'private'
          ? { ...offer, house: offer.house && { area: offer.house.areaM2 } }
          : {
              source: offer.source,
              price: offer.price,
              status: offer.status,
              secondarySale: offer.secondarySale,
              house: offer.house && { area: offer.house.areaM2 },
              lastChange: offer.lastChange && [
                offer.lastChange.previousOn,
                offer.lastChange.amount,
                roundHundredths(offer.lastChange.percent)
              ]
            },
      scheme: {
        rings: roundRings(scheme.rings),
        sharedBoundary: roundHundredths(scheme.sharedBoundaryM),
        soldCount: scheme.soldCount,
        neighbors: scheme.neighbors.length
      },
      unitPrice: unitPrice === undefined ? undefined : roundHundredths(unitPrice),
      comparison: comparison && {
        codes: comparison.codes.map((code) => {
          if (!code.startsWith(parcel.code.slice(0, 4))) {
            throw new Error(`Unexpected comparison across parts: ${parcel.code}, ${code}`);
          }
          return code.slice(4);
        }),
        median: roundHundredths(comparison.median),
        difference: roundHundredths(comparison.difference),
        percent: roundHundredths(comparison.percent)
      },
      checkpoints: distances(gates)
    })
  );
  const body = JSON.stringify({ checkpoints, rows: summaries });
  const rows = decodeSnapshot(buySnapshotSchema.parse(JSON.parse(body)));
  const digest = createHash('sha256').update(body).digest();
  const version = digest.toString('hex');
  const integrity = `sha256-${digest.toString('base64')}`;
  return { rows, body, version, integrity, url: `/static/buy-catalog/${version}.json` };
};

let snapshot: ReturnType<typeof buildBuySnapshot> | undefined;
export const getBuySnapshot = () => (snapshot ??= buildBuySnapshot());
