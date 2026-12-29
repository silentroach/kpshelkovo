import { closestPair, intersectPolygons } from '@shelkovo/geo';

import type { ForestContact, ForestScheme } from './forest-types';
import { contact, mergeIntervals, pointAlong } from './offer-geometry';
import type { Interval, MeasuredSide, OfferGeometry, OfferPoint } from './offer-geometry-types';
import { intersectsBox } from './scheme-frame';

const edgesOf = (ring: readonly OfferPoint[]): MeasuredSide[] =>
  ring.slice(1).map((end, i) => {
    const start = ring[i]!;
    return { start, end, lengthM: Math.hypot(end[0] - start[0], end[1] - start[1]) };
  });

const sharedSides = (geometry: OfferGeometry, edges: readonly MeasuredSide[]) => {
  const contacts: ForestContact[] = [];
  for (const ring of geometry.openRings) {
    for (const stretch of ring) {
      const intervals: Interval[] = [];
      for (const edge of edges) {
        const overlap = contact(stretch, edge);
        if (overlap && contact(edge, stretch)) {
          intervals.push(overlap);
        }
      }
      for (const [from, to] of mergeIntervals(intervals)) {
        contacts.push({
          side: stretch.side,
          start: pointAlong(stretch, from),
          end: pointAlong(stretch, to),
          lengthM: to - from
        });
      }
    }
  }
  return contacts;
};

export const buildForest = (polygons: readonly OfferGeometry['rings'][]) => {
  const woods = polygons.map((rings) => ({ rings, edges: rings.flatMap(edgesOf) }));
  const edges = woods.flatMap((wood) => wood.edges);

  return (geometry: OfferGeometry, x: number, y: number, rx: number, ry: number) => {
    const nearby = woods.filter((wood) =>
      wood.edges.some((edge) => intersectsBox(edge, x, y, rx, ry))
    );
    const frame: OfferGeometry['rings'] = [
      [
        [x - rx, y - ry],
        [x + rx, y - ry],
        [x + rx, y + ry],
        [x - rx, y + ry],
        [x - rx, y - ry]
      ]
    ];
    // Измерения требуют исходных рёбер: у обрезанного полигона есть искусственные стороны.
    const rings = nearby.flatMap((wood) => intersectPolygons(wood.rings, frame).flat());
    const scheme: ForestScheme | undefined = rings.length
      ? {
          rings,
          contacts: sharedSides(
            geometry,
            nearby.flatMap((wood) => wood.edges)
          )
        }
      : undefined;
    const pair = scheme?.contacts.length ? undefined : closestPair(geometry.sides, edges);
    const path =
      pair && (pair.start[0] !== pair.end[0] || pair.start[1] !== pair.end[1]) ? pair : undefined;
    return { scheme, path };
  };
};
