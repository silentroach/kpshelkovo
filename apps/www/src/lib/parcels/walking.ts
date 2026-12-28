import { calculateDistance } from '@shelkovo/geo';

import type { Place } from '@/lib/places/types';

import type { WalkingTarget } from './access-types';

const moscowMonth = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Moscow', month: 'numeric' });

// The marker is in the water. The place geometry supplies the paths to the shore.
const shoreTargets = (place: Place): WalkingTarget[] => {
  const targets: WalkingTarget[] = [];
  for (const { geometry } of place.geometry?.features ?? []) {
    if (geometry.type !== 'LineString') {
      continue;
    }
    const path = geometry.coordinates;
    let extraM = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1]!;
      const [u, v] = path[i]!;
      extraM += calculateDistance(y, x, v, u) * 1000;
    }
    targets.push({
      slug: place.slug,
      name: place.name,
      category: 'trail',
      point: path[0]!,
      extraM
    });
  }
  return targets;
};

export const walkingTargets = (
  places: readonly Place[],
  buildMs = Date.now()
): readonly WalkingTarget[] => {
  const month = Number(moscowMonth.format(buildMs));
  const targets: WalkingTarget[] = [];
  for (const place of places) {
    if (
      !place.showOnMap ||
      place.status !== 'existing' ||
      place.availability === 'closed' ||
      place.mapLayer
    ) {
      continue;
    }
    const { slug, name, coordinates } = place;
    const add = (category: string) => {
      targets.push({ slug, name, category, point: [coordinates.lng, coordinates.lat], extraM: 0 });
    };
    switch (place.marker) {
      case 'titanic':
        add('playground');
        break;
      case 'foodtruck':
        add('food');
        break;
      case 'park':
        add('park');
        break;
      case 'fish':
        targets.push(...shoreTargets(place));
        break;
      case 'beach':
        if (month >= 6 && month <= 8) {
          add('beach');
        }
        break;
      case 'skis':
        if (month === 12 || month <= 2) {
          add('trail');
        }
        break;
    }
  }
  return targets;
};
