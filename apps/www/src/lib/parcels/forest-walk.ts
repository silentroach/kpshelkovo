import { createLineSplitter } from '@shelkovo/geo';

import { locate, routesTo } from '@/lib/roads/routing';

import { nearestRoad } from './access';
import { type buildFrontages, maxApproachM } from './frontage';
import type { Frontage } from './frontage-types';
import type { OfferGeometry, OfferPoint } from './offer-geometry-types';

const toleranceM = 0.005;
const distance = ([x, y]: OfferPoint, [u, v]: OfferPoint) => Math.hypot(x - u, y - v);

const covered = (split: ReturnType<typeof createLineSplitter>, a: OfferPoint, b: OfferPoint) =>
  split([a, b]).reduce(
    (sum, { inside, line }) => sum + (inside ? distance(line[0]!, line.at(-1)!) : 0),
    0
  );

export const createForestWalk = (frontages: ReturnType<typeof buildFrontages>) => {
  const { network, roadPoint, splitObstacles } = frontages;
  const target = (end: OfferPoint) => {
    const hit = nearestRoad(frontages, end, 'walk');
    if (!hit || hit.meters > maxApproachM || covered(splitObstacles, end, hit.foot) > toleranceM) {
      return;
    }
    return { meters: hit.meters, route: routesTo(network, hit.location, 'walk') };
  };
  const targets = new Map<string, ReturnType<typeof target>>();

  const origin = (geometry: OfferGeometry, frontage: Frontage, start: OfferPoint) => {
    const own = createLineSplitter([geometry.rings]);
    const allowed = (foot: OfferPoint, meters: number, viaExit: boolean) => {
      const inside = covered(own, start, foot);
      return (
        (!viaExit || inside >= toleranceM) &&
        meters - inside <= maxApproachM &&
        covered(splitObstacles, start, foot) - inside <= toleranceM
      );
    };
    const hit = nearestRoad(frontages, start, 'walk');
    if (hit && allowed(hit.foot, hit.meters, false)) {
      return hit;
    }
    // Only a crossing of the parcel itself can justify using its regular exit.
    const exit = frontage.walkApproach?.point ?? frontage.exit;
    const location = exit && locate(network, exit);
    if (!location) {
      return;
    }
    const { segment, fraction } = location;
    const [x, y] = roadPoint(segment.start);
    const [u, v] = roadPoint(segment.end);
    const foot: OfferPoint = [x + fraction * (u - x), y + fraction * (v - y)];
    const meters = distance(start, foot);
    if (allowed(foot, meters, true)) {
      return { location, meters };
    }
  };

  return (
    geometry: OfferGeometry,
    frontage: Frontage,
    start: OfferPoint,
    end: OfferPoint
  ): number | undefined => {
    const key = end.join(',');
    if (!targets.has(key)) {
      targets.set(key, target(end));
    }
    const destination = targets.get(key);
    if (!destination) {
      return;
    }
    const from = origin(geometry, frontage, start);
    if (!from) {
      return;
    }
    const path = destination.route(from.location);
    if (path) {
      return from.meters + path.meters + destination.meters;
    }
  };
};
