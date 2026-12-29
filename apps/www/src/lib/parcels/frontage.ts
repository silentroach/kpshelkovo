import { createLineSplitter } from '@shelkovo/geo';

import ponds from '@/data/places/hunting-ponds.geojson?raw';
import { parseEditorialGeometry } from '@/lib/geometry/editorial-mapper';
import type { EditorialPosition } from '@/lib/geometry/editorial-types';
import type { End } from '@/lib/roads/routing-types';

import { measureFrontage, MIN_RUN_M } from './frontage-measure';
import type { Frontage, Road, Segment } from './frontage-types';
import type { buildOfferGeometry } from './offer-geometry';
import type { OfferPoint, OpenSide } from './offer-geometry-types';
import { offerRoads } from './offer-roads';
import { centerSchemeRoads } from './scheme-roads';

const segments = (line: readonly OfferPoint[]): Segment[] =>
  line.slice(1).map((end, i) => ({ start: line[i]!, end }));

const water = parseEditorialGeometry(JSON.parse(ponds), 'hunting-ponds').features.flatMap(
  ({ geometry }) =>
    geometry.type === 'MultiPolygon'
      ? geometry.coordinates.flat()
      : geometry.type === 'Polygon'
        ? geometry.coordinates
        : []
);

// Reviewed registration in metres (docs/road-updates.md). Display settings may change
// independently. Only the overlay moves; routing and surface cuts use original nodes.
const roadEast = -8.2;
const roadNorth = -0.3;

export const maxApproachM = 10;

export const buildFrontages = (
  { byCode, project, unproject }: ReturnType<typeof buildOfferGeometry>,
  lines = offerRoads
) => {
  const shapes = Array.from(byCode.values());
  const nodes = new Map<string, OfferPoint>();
  const roadPoint = ({ id, point }: End): OfferPoint => {
    const node = nodes.get(id);
    if (node) {
      return node;
    }
    const [x, y] = project(point);
    const projected: OfferPoint = [x + roadEast, y + roadNorth];
    nodes.set(id, projected);
    return projected;
  };
  const toAxis = ([x, y]: OfferPoint) => unproject([x - roadEast, y - roadNorth]);
  const placePoint = (point: EditorialPosition): OfferPoint => {
    const [x, y] = project(point);
    return [x - 5.2, y - 3.3];
  };
  const banks = water.map((ring) => ring.map(placePoint));
  const split = createLineSplitter([...shapes.map((shape) => shape.rings), banks]);
  const blocked = (a: OfferPoint, b: OfferPoint) =>
    split([a, b]).some((fragment) => fragment.inside);
  const roads: Road[] = [];
  const cuts = new Set<OfferPoint>();
  const network = lines.filter(({ start, end, asphalt }) => {
    const a = roadPoint(start);
    const b = roadPoint(end);
    if (blocked(a, b)) {
      return false;
    }
    if (end.id.startsWith('surface:')) {
      cuts.add(b);
    }
    roads.push({ start: a, end: b, asphalt });
    return true;
  });
  const obstacles: Segment[] = shapes.flatMap((shape) => shape.sides);
  obstacles.push(...banks.flatMap(segments));
  const drawing = centerSchemeRoads(
    roads,
    shapes.flatMap((shape) => shape.openRings.flat()),
    blocked,
    cuts
  );
  // Count before filtering: removing a blocked segment must not create a dead end.
  const degree = new Map<string, number>();
  for (const { start, end } of lines) {
    for (const { id } of [start, end]) {
      degree.set(id, (degree.get(id) ?? 0) + 1);
    }
  }
  const endpoint = (node: End, next: End) => ({
    point: node.point,
    tip: roadPoint(node),
    next: roadPoint(next)
  });
  const tips = network.flatMap(({ start, end, walk }) => {
    const ends = [];
    if (degree.get(start.id) === 1 && (walk === 'both' || walk === 'forward')) {
      ends.push(endpoint(start, end));
    }
    if (degree.get(end.id) === 1 && (walk === 'both' || walk === 'reverse')) {
      ends.push(endpoint(end, start));
    }
    return ends;
  });
  const walkApproach = (sides: readonly OpenSide[]): Frontage['walkApproach'] => {
    let best: Frontage['walkApproach'];
    for (const { start, end, lengthM, outward } of sides) {
      if (lengthM < MIN_RUN_M) {
        continue;
      }
      const center: OfferPoint = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
      const sx = end[0] - start[0];
      const sy = end[1] - start[1];
      for (const { point, tip, next } of tips) {
        const dx = tip[0] - center[0];
        const dy = tip[1] - center[1];
        const extraM = Math.hypot(dx, dy);
        if (extraM > maxApproachM || (best && extraM >= best.extraM)) {
          continue;
        }
        // Require an exterior tip whose perpendicular projection lies inside the side.
        const along = (sx * dx + sy * dy) / lengthM;
        if (outward * (sx * dy - sy * dx) <= 0 || Math.abs(along) >= lengthM / 2) {
          continue;
        }
        // The approach must continue onto the road without doubling back.
        if (dx * (next[0] - tip[0]) + dy * (next[1] - tip[1]) > 0 && !blocked(center, tip)) {
          best = { point, extraM };
        }
      }
    }
    return best;
  };
  return {
    roadPoint,
    placePoint,
    banks,
    splitObstacles: split,
    network,
    frontage: (code: string): Frontage => {
      const shape = byCode.get(code)!;
      const result = measureFrontage(shape, roads, obstacles, toAxis, drawing);
      const approach = result.roadM === undefined && walkApproach(shape.openRings.flat());
      return approach ? { ...result, walkApproach: approach } : result;
    }
  };
};
