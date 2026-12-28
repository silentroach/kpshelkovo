import { createHash } from 'node:crypto';

import { loadParcelsData } from '@/lib/parcels/load';
import { buildParcelCatalog } from '@/lib/parcels/offer-catalog';
import { loadPlaces } from '@/lib/places/load';

import { decodeSnapshot } from './decode-snapshot';
import { buildDetail } from './detail-public';
import { detailScheme } from './load-detail';
import { roundHundredths, roundRings } from './rounding';
import { buySnapshotSchema } from './summary-schema';
import type { BuySnapshot, BuySummary, ParcelCard } from './types';

const loadCatalog = async () => {
  const [parcels, places] = await Promise.all([loadParcelsData(), loadPlaces()]);
  return buildParcelCatalog(parcels, places);
};

let catalog: ReturnType<typeof loadCatalog> | undefined;
const getParcelCatalog = () => (catalog ??= loadCatalog());
export const getCatalog = async () => (await getParcelCatalog()).offers;
const loadCards = async (): Promise<ReadonlyMap<string, ParcelCard>> => {
  const { cards } = await getParcelCatalog();
  return new Map(
    cards.map(({ parcel, scheme, access, checkpoints }) => [
      parcel.code,
      {
        parcel,
        access,
        checkpoints,
        // Обе карточки используют ту же точность, что и раскрытая строка каталога.
        scheme: detailScheme(
          {
            rings: roundRings(scheme.rings),
            sharedBoundaryM: roundHundredths(scheme.sharedBoundaryM),
            soldCount: scheme.soldCount
          },
          buildDetail(parcel.code, scheme)
        )
      }
    ])
  );
};
let parcelCards: ReturnType<typeof loadCards> | undefined;
export const getParcelCards = () => (parcelCards ??= loadCards());

const buildBuySnapshot = async () => {
  const checkpoints: BuySnapshot['checkpoints'] = {};
  const destinations: BuySnapshot['destinations'] = {};
  const distances = (gates: BuySummary['checkpoints']) => {
    const result: BuySnapshot['rows'][number]['checkpoints'] = {};
    for (const status of ['open', 'closed'] as const) {
      const gate = gates[status];
      if (!gate) {
        continue;
      }
      const key = gate.slug.replace(/-checkpoint$/, '');
      checkpoints[key] ??= { name: gate.name, open: status === 'open' };
      result[key] =
        gate.asphaltM === undefined || gate.gravelM === undefined
          ? [gate.meters]
          : [gate.meters, gate.asphaltM, gate.gravelM];
    }
    return result;
  };
  const summaries = (await getCatalog()).map(
    ({
      parcel,
      offer,
      scheme,
      unitPrice,
      checkpoints: gates,
      comparison,
      similarCodes,
      access
    }) => ({
      similarCodes,
      access: access && {
        perimeterM: access.perimeterM,
        roadM: access.roadM,
        asphaltM: access.asphaltM,
        fullyPaved: access.fullyPaved,
        walks: access.walks.map(({ slug, name, category, meters }) => {
          destinations[slug] ??= { name, category };
          return [slug, meters];
        })
      },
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
  const body = JSON.stringify({ checkpoints, destinations, rows: summaries });
  const rows = decodeSnapshot(buySnapshotSchema.parse(JSON.parse(body)));
  const digest = createHash('sha256').update(body).digest();
  const version = digest.toString('hex');
  const integrity = `sha256-${digest.toString('base64')}`;
  return { rows, body, version, integrity, url: `/static/buy-catalog/${version}.json` };
};

let snapshot: ReturnType<typeof buildBuySnapshot> | undefined;
export const getBuySnapshot = () => (snapshot ??= buildBuySnapshot());
