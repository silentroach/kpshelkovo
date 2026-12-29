import type { EditorialPosition } from '@/lib/geometry/editorial-types';
import { locate, routesTo } from '@/lib/roads/routing';
import type { Location } from '@/lib/roads/routing-types';

import type { ParcelAccess, Walk, WalkingTarget } from './access-types';
import type { buildFrontages } from './frontage';
import type { Frontage } from './frontage-types';
import type { OfferPoint } from './offer-geometry-types';
import type { CheckpointDistance, CheckpointPlace } from './offer-types';

// Keep the original edge: a projection is a destination, never a new junction.
export const nearestRoad = (
  { network, roadPoint }: ReturnType<typeof buildFrontages>,
  target: OfferPoint,
  mode: 'walk' | 'drive'
) => {
  let best:
    | { readonly location: Location; readonly meters: number; readonly foot: OfferPoint }
    | undefined;
  for (const segment of network) {
    if (segment[mode] === 'none') {
      continue;
    }
    const [x, y] = roadPoint(segment.start);
    const [u, v] = roadPoint(segment.end);
    const dx = u - x;
    const dy = v - y;
    const size = dx * dx + dy * dy;
    if (!size) {
      continue;
    }
    const t = ((target[0] - x) * dx + (target[1] - y) * dy) / size;
    const fraction = Math.max(0, Math.min(1, t));
    const foot: OfferPoint = [x + fraction * dx, y + fraction * dy];
    const meters = Math.hypot(target[0] - foot[0], target[1] - foot[1]);
    if (best && meters >= best.meters) {
      continue;
    }
    best = { location: { segment, fraction }, meters, foot };
  }
  return best;
};

export const createAccess = (
  places: readonly CheckpointPlace[],
  targets: readonly WalkingTarget[],
  frontages: ReturnType<typeof buildFrontages>
) => {
  const segments = frontages.network;
  const walks = targets.flatMap(({ slug, name, category, point, extraM }) => {
    const start = nearestRoad(frontages, frontages.placePoint(point), 'walk');
    return start
      ? [
          {
            slug,
            name,
            category,
            extraM: start.meters + extraM,
            route: routesTo(segments, start.location, 'walk')
          }
        ]
      : [];
  });
  const checkpoints = places.flatMap(({ slug, name, status, availability, coordinates }) => {
    if (status !== 'existing') {
      return [];
    }
    const point = frontages.placePoint([coordinates.lng, coordinates.lat]);
    const closed = availability === 'closed';
    // Путь до закрытого шлагбаума не заменяет путь до открытого КПП.
    const category = closed ? 'closed-checkpoint' : 'checkpoint';
    const walk = nearestRoad(frontages, point, 'walk');
    if (walk) {
      walks.push({
        slug,
        name,
        category,
        extraM: 0,
        route: routesTo(segments, walk.location, 'walk')
      });
    }
    const drive = nearestRoad(frontages, point, 'drive');
    if (!drive) {
      return [];
    }
    return [
      {
        slug,
        name,
        closed,
        drive: routesTo(segments, drive.location, 'drive'),
        paved: closed ? undefined : routesTo(segments, drive.location, 'paved')
      }
    ];
  });
  return (exit?: EditorialPosition, approach?: Frontage['walkApproach']): ParcelAccess => {
    const point = approach?.point ?? exit;
    const start = point && locate(segments, point);
    if (!start) {
      return { fullyPaved: false, walks: [] };
    }
    let open: CheckpointDistance | undefined;
    let closed: CheckpointDistance | undefined;
    let fullyPaved = false;
    for (const gate of approach ? [] : checkpoints) {
      const route = gate.drive(start);
      if (!route) {
        continue;
      }
      if (gate.paved?.(start)) {
        fullyPaved = true;
      }
      const { meters, asphaltM } = route;
      const distance = {
        slug: gate.slug,
        name: gate.name,
        meters,
        asphaltM,
        gravelM: meters - asphaltM
      };
      if (gate.closed) {
        if (!closed || meters < closed.meters) {
          closed = distance;
        }
      } else if (!open || meters < open.meters) {
        open = distance;
      }
    }
    const nearest = new Map<string, Walk>();
    for (const { slug, name, category, extraM, route } of walks) {
      const path = route(start);
      if (!path) {
        continue;
      }
      const meters = path.meters + extraM + (approach?.extraM ?? 0);
      if (meters < (nearest.get(category)?.meters ?? Infinity)) {
        nearest.set(category, { category, name, slug, meters });
      }
    }
    return {
      open,
      closed,
      fullyPaved,
      walks: [...nearest.values()].sort((a, b) => a.meters - b.meters)
    };
  };
};
