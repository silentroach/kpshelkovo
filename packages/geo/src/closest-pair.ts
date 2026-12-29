import type { PlanarSegment, PolygonPosition } from './types.ts';

const intersection = (a: PlanarSegment, b: PlanarSegment): PolygonPosition | undefined => {
  const ax = a.end[0] - a.start[0];
  const ay = a.end[1] - a.start[1];
  const bx = b.end[0] - b.start[0];
  const by = b.end[1] - b.start[1];
  const det = ax * by - ay * bx;
  if (!det) {
    // Projections also cover collinear overlaps and zero-length segments.
    return;
  }
  const dx = b.start[0] - a.start[0];
  const dy = b.start[1] - a.start[1];
  const t = (dx * by - dy * bx) / det;
  const u = (dx * ay - dy * ax) / det;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [a.start[0] + t * ax, a.start[1] + t * ay];
  }
};

/**
 * Shortest planar segment from the first set of segments to the second.
 * Returns coincident points on contact, or undefined if either set is empty.
 * Equal positive distances favour start vertices in traversal order, then end vertices.
 */
export const closestPair = (
  first: readonly PlanarSegment[],
  second: readonly PlanarSegment[]
): PlanarSegment | undefined => {
  let best: PlanarSegment | undefined;
  let squared = Infinity;
  let fromEnd = false;
  const consider = (p: PolygonPosition, edge: PlanarSegment, reverse: boolean, end: boolean) => {
    if (!squared) {
      return;
    }
    const [x, y] = edge.start;
    const dx = edge.end[0] - x;
    const dy = edge.end[1] - y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? ((p[0] - x) * dx + (p[1] - y) * dy) / lengthSquared : 0;
    if (t > 0 && t < 1 && (p[0] - x) * dy === (p[1] - y) * dx) {
      squared = 0;
      best = { start: p, end: p };
      return;
    }
    const u = t <= 0 ? x : t >= 1 ? edge.end[0] : x + t * dx;
    const v = t <= 0 ? y : t >= 1 ? edge.end[1] : y + t * dy;
    const distance = (p[0] - u) ** 2 + (p[1] - v) ** 2;
    if (distance < squared || (distance === squared && fromEnd && !end)) {
      squared = distance;
      fromEnd = end;
      best = reverse ? { start: [u, v], end: p } : { start: p, end: [u, v] };
    }
  };
  for (const a of first) {
    const left = Math.min(a.start[0], a.end[0]);
    const right = Math.max(a.start[0], a.end[0]);
    const bottom = Math.min(a.start[1], a.end[1]);
    const top = Math.max(a.start[1], a.end[1]);
    for (const b of second) {
      const dx = Math.max(
        0,
        left - Math.max(b.start[0], b.end[0]),
        Math.min(b.start[0], b.end[0]) - right
      );
      const dy = Math.max(
        0,
        bottom - Math.max(b.start[1], b.end[1]),
        Math.min(b.start[1], b.end[1]) - top
      );
      if (dx * dx + dy * dy > squared) {
        continue;
      }
      if (!dx && !dy) {
        const point = intersection(a, b);
        if (point) {
          return { start: point, end: point };
        }
      }
      consider(a.start, b, false, false);
      consider(b.start, a, true, false);
      consider(a.end, b, false, true);
      consider(b.end, a, true, true);
      if (!squared) {
        return best;
      }
    }
  }
  return best;
};
