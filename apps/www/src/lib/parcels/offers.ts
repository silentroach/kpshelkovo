import type { ParcelListing } from './listing-types';
import type { OfferComparison, OfferPosition, ParcelOffer, PricedLand } from './offer-types';
import type { Parcel, ParcelsDataset } from './types';

export const resolveParcelOffer = (
  parcel: Parcel,
  listing?: ParcelListing
): ParcelOffer | undefined => {
  if (listing) {
    return {
      source: 'private',
      price: listing.price,
      url: listing.url,
      publishedOn: listing.publishedOn,
      house: listing.house
    };
  }
  if (parcel.status !== 'available' && parcel.status !== 'reserved') {
    return;
  }

  const price = parcel.priceHistory.at(-1)?.price;
  const previous = parcel.priceHistory.at(-2);
  return {
    source: 'developer',
    status: parcel.status,
    price,
    house: parcel.house,
    secondarySale: parcel.secondarySale,
    history: parcel.priceHistory,
    lastChange:
      price && previous
        ? {
            previousOn: previous.on,
            amount: price - previous.price,
            percent: ((price - previous.price) * 100) / previous.price
          }
        : undefined
  };
};

export const selectParcelOffers = (
  dataset: Pick<ParcelsDataset, 'parcels' | 'listings'>
): readonly OfferPosition[] => {
  const positions: OfferPosition[] = [];
  // В отличие от byCode, parcels содержит одну запись на позицию, независимо от алиасов.
  for (const parcel of dataset.parcels) {
    const offer = resolveParcelOffer(parcel, dataset.listings?.get(parcel.code));
    if (!offer) {
      continue;
    }
    positions.push({
      parcel,
      offer,
      unitPrice:
        !offer.house && offer.price && parcel.areaM2
          ? (offer.price * 100) / parcel.areaM2
          : undefined
    });
  }
  return positions;
};

const locationKey = ({ parcel }: OfferPosition): string =>
  `${parcel.part}:${[...new Set(parcel.features)].sort().join(',')}`;

export const compareParcelOffers = (
  positions: readonly OfferPosition[]
): ReadonlyMap<string, OfferComparison> => {
  const comparisons = new Map<string, OfferComparison>();
  const land = positions.filter(
    (position): position is PricedLand =>
      position.unitPrice !== undefined && position.parcel.areaM2 !== undefined
  );
  for (const group of Map.groupBy(land, locationKey).values()) {
    if (group.length < 6) {
      continue;
    }
    group.sort((a, b) => a.unitPrice - b.unitPrice);
    for (const { parcel, unitPrice } of group) {
      const peers = group.filter(
        ({ parcel: other }) =>
          other.code !== parcel.code && Math.abs(other.areaM2 - parcel.areaM2) * 5 <= parcel.areaM2
      );
      if (peers.length < 5) {
        continue;
      }
      const middle = Math.floor(peers.length / 2);
      const median =
        peers.length % 2
          ? peers[middle]!.unitPrice
          : (peers[middle - 1]!.unitPrice + peers[middle]!.unitPrice) / 2;
      const difference = unitPrice - median;
      comparisons.set(parcel.code, {
        codes: peers.map(({ parcel }) => parcel.code),
        median,
        difference,
        percent: (difference * 100) / median
      });
    }
  }
  return comparisons;
};
