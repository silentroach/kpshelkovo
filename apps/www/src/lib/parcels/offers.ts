import type { ParcelListing } from './listing-types';
import type { OfferComparison, OfferPosition, ParcelOffer, PricedLand } from './offer-types';
import type { Parcel, ParcelPriceObservation, ParcelsDataset } from './types';

export const developerPriceSeries = (history: readonly ParcelPriceObservation[]) => {
  const series: ParcelPriceObservation[][] = [];
  for (const point of history) {
    const current = series.at(-1);
    if (!current || current[0]!.house !== point.house) {
      series.push([point]);
    } else {
      current.push(point);
    }
  }
  return series;
};

export const currentDeveloperPrice = (parcel: Parcel) => {
  const latest = parcel.priceHistory.at(-1);
  const house = latest?.house ?? parcel.lastPriceHouse;
  return house === undefined || house === !!parcel.house ? latest : undefined;
};

export const resolveParcelOfferSource = (parcel: Parcel, listing?: ParcelListing) => {
  if (listing) {
    return {
      source: 'private',
      price: listing.price,
      url: listing.url,
      publishedOn: listing.publishedOn,
      house: listing.house
    } as const;
  }
  if (parcel.status === 'available' || parcel.status === 'reserved') {
    return {
      source: 'developer',
      status: parcel.status,
      house: parcel.house,
      latest: currentDeveloperPrice(parcel)
    } as const;
  }
};

export const resolveParcelOffer = (
  parcel: Parcel,
  listing?: ParcelListing
): ParcelOffer | undefined => {
  const sale = resolveParcelOfferSource(parcel, listing);
  if (!sale || sale.source === 'private') {
    return sale;
  }
  const price = sale.latest?.price;
  if (!price) {
    throw new Error(`Missing full price for ${parcel.code}`);
  }
  const history = developerPriceSeries(parcel.priceHistory).at(-1)!;
  const previous = history.at(-2);
  return {
    source: sale.source,
    status: sale.status,
    price,
    house: sale.house,
    secondarySale: parcel.secondarySale,
    history,
    lastChange: previous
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
      unitPrice: !offer.house && parcel.areaM2 ? (offer.price * 100) / parcel.areaM2 : undefined
    });
  }
  return positions;
};

const locationKey = ({ parcel }: OfferPosition): string =>
  `${parcel.part}:${[...new Set(parcel.features)].sort().join(',')}`;

export const similarLand = (positions: readonly OfferPosition[]) => {
  const groups = new Map<string, readonly PricedLand[]>();
  const land = positions.filter(
    (position): position is PricedLand =>
      position.unitPrice !== undefined && position.parcel.areaM2 !== undefined
  );
  for (const group of Map.groupBy(land, locationKey).values()) {
    if (group.length < 2) {
      continue;
    }
    group.sort((a, b) => a.unitPrice - b.unitPrice);
    for (const { parcel } of group) {
      const peers = group.filter(
        ({ parcel: other }) =>
          other.code !== parcel.code && Math.abs(other.areaM2 - parcel.areaM2) * 5 <= parcel.areaM2
      );
      if (peers.length) {
        groups.set(parcel.code, peers);
      }
    }
  }
  return groups;
};

export const compareParcelOffers = (
  positions: readonly OfferPosition[],
  groups = similarLand(positions)
): ReadonlyMap<string, OfferComparison> => {
  const comparisons = new Map<string, OfferComparison>();
  for (const { parcel, unitPrice } of positions) {
    const peers = groups.get(parcel.code);
    if (!peers || peers.length < 5 || unitPrice === undefined) {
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
  return comparisons;
};
