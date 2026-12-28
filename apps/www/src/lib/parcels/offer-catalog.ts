import { calculateDistance } from '@shelkovo/geo';

import { buildOfferGeometry } from './offer-geometry';
import type { CheckpointDistance, CheckpointPlace } from './offer-types';
import { compareParcelOffers, selectParcelOffers } from './offers';
import type { ParcelPosition, ParcelsDataset } from './types';

const checkpointSlugs = new Set([
  'forest-checkpoint',
  'river-checkpoint',
  'village-checkpoint',
  'park-checkpoint'
]);

export const nearestCheckpoints = (
  [lng, lat]: ParcelPosition,
  places: readonly CheckpointPlace[]
) => {
  let open: CheckpointDistance | undefined;
  let closed: CheckpointDistance | undefined;
  for (const place of places) {
    if (!checkpointSlugs.has(place.slug) || place.status !== 'existing') {
      continue;
    }
    const distance = {
      slug: place.slug,
      name: place.name,
      meters: calculateDistance(lat, lng, place.coordinates.lat, place.coordinates.lng) * 1000
    };
    if (place.availability === 'closed') {
      if (!closed || distance.meters < closed.meters) {
        closed = distance;
      }
    } else if (!open || distance.meters < open.meters) {
      open = distance;
    }
  }
  return { open, closed: open && closed && open.meters <= closed.meters ? undefined : closed };
};

export const buildParcelOfferCatalog = (
  dataset: ParcelsDataset,
  places: readonly CheckpointPlace[]
) => {
  const positions = selectParcelOffers(dataset);
  const comparisons = compareParcelOffers(positions);
  const geometryByCode = buildOfferGeometry(dataset.parcels);
  return positions.map((position) => {
    const code = position.parcel.code;
    const { offer } = position;
    if (!offer.price) {
      throw new Error(`Missing full price for ${code}`);
    }
    const geometry = geometryByCode.get(code)!;
    const neighbors = geometry.neighbors.map(({ code, lengthM }) => {
      const neighbor = dataset.byCode.get(code)!;
      const shape = geometryByCode.get(code)!;
      return {
        code,
        lengthM,
        status: neighbor.status,
        rings: shape.rings,
        labelM: shape.labelM
      };
    });
    return {
      ...position,
      offer: { ...offer, price: offer.price } as const,
      comparison: comparisons.get(code),
      scheme: {
        rings: geometry.rings,
        labelM: geometry.labelM,
        sides: geometry.sides,
        sharedBoundaryM: geometry.sharedBoundaryM,
        neighbors,
        soldCount: neighbors.filter(({ status }) => status === 'sold').length
      },
      checkpoints: nearestCheckpoints(geometry.label, places)
    };
  });
};
