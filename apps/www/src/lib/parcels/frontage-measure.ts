import type { Frontage, Road, Segment, Stretch } from './frontage-types';
import type { OfferGeometry, OfferPoint, OpenSide } from './offer-geometry-types';
import { intersectsBox, mask, schemeFrame } from './scheme-frame';
import type { ParcelPosition } from './types';

// Guard against isolated slivers at junctions and misaligned road ends.
// Apply this to a continuous frontage, never to individual surface fragments.
export const MIN_RUN_M = 5;
const MAX_AXIS_M = 15;
const EPS = 1e-7;
const at = ({ start, end }: Segment, t: number): OfferPoint => [
  start[0] + (end[0] - start[0]) * t,
  start[1] + (end[1] - start[1]) * t
];

// In the side's local frame x is chainage, y is distance outwards.
// Split at projected vertices, including every change of road surface.
const facing = (side: OpenSide, roads: readonly Road[], obstacles: readonly Segment[]) => {
  const { start, lengthM, outward } = side;
  const ux = (side.end[0] - start[0]) / lengthM;
  const uy = (side.end[1] - start[1]) / lengthM;
  const local = ([x, y]: OfferPoint) => ({
    x: (x - start[0]) * ux + (y - start[1]) * uy,
    y: outward * ((y - start[1]) * ux - (x - start[0]) * uy)
  });
  const cuts = [0, lengthM];
  const project = (segment: Segment, asphalt?: boolean) => {
    const a = local(segment.start);
    const b = local(segment.end);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lo = Math.max(0, Math.min(a.x, b.x));
    const hi = Math.min(lengthM, Math.max(a.x, b.x));
    if (hi - lo <= EPS || Math.max(a.y, b.y) <= EPS || Math.min(a.y, b.y) > MAX_AXIS_M) {
      return;
    }
    // Reject transverse roads, including approaches at intersections.
    if (asphalt !== undefined && Math.abs(dy) > Math.abs(dx) * Math.tan(Math.PI / 6)) {
      return;
    }
    cuts.push(lo, hi);
    if (Math.abs(dy) > EPS) {
      for (const y of [0, MAX_AXIS_M]) {
        const x = a.x + ((y - a.y) * dx) / dy;
        if (x > lo && x < hi) {
          cuts.push(x);
        }
      }
    }
    const t = (x: number) => (x - a.x) / dx;
    return {
      lo,
      hi,
      asphalt,
      distance: (x: number) => a.y + t(x) * dy,
      point: (x: number) => at(segment, t(x))
    };
  };
  const axes = roads.map((road) => project(road, road.asphalt)).filter((hit) => !!hit);
  if (!axes.length) {
    return [];
  }
  const hits = axes.concat(obstacles.map((segment) => project(segment)).filter((hit) => !!hit));
  // Order along the outward ray can also change where an axis enters
  // another parcel or crosses a second axis between their vertices.
  for (const axis of axes) {
    for (const hit of hits) {
      const lo = Math.max(axis.lo, hit.lo);
      const hi = Math.min(axis.hi, hit.hi);
      if (hi <= lo) {
        continue;
      }
      const a = axis.distance(lo) - hit.distance(lo);
      const b = axis.distance(hi) - hit.distance(hi);
      if (a * b < 0) {
        cuts.push(lo + ((hi - lo) * a) / (a - b));
      }
    }
  }
  cuts.sort((a, b) => a - b);
  const stretches: Stretch[] = [];
  let previous;
  for (let i = 1; i < cuts.length; i++) {
    const from = cuts[i - 1]!;
    const to = cuts[i]!;
    if (to - from <= EPS) {
      continue;
    }
    const mid = (from + to) / 2;
    let nearest;
    let distance = MAX_AXIS_M;
    for (const hit of hits) {
      if (mid < hit.lo || mid > hit.hi) {
        continue;
      }
      const d = hit.distance(mid);
      if (d > EPS && d <= distance) {
        nearest = hit;
        distance = d;
      }
    }
    if (nearest?.asphalt === undefined) {
      previous = undefined;
      continue;
    }
    // A vertex behind the road splits a visibility test, not the measured stretch.
    const prior = previous === nearest ? stretches.pop() : undefined;
    stretches.push({
      start: prior?.start ?? at(side, from / lengthM),
      end: at(side, to / lengthM),
      lengthM: (prior?.lengthM ?? 0) + (to - from),
      road: {
        start: prior?.road.start ?? nearest.point(from),
        end: nearest.point(to),
        asphalt: nearest.asphalt
      }
    });
    previous = nearest;
  }
  return stretches;
};

const continuous = (a: Stretch, b: Stretch) =>
  Math.hypot(a.end[0] - b.start[0], a.end[1] - b.start[1]) < EPS;

const runsOf = (pieces: readonly Stretch[]) => {
  const runs: Stretch[][] = [];
  for (const piece of pieces) {
    const run = runs.at(-1);
    if (run && continuous(run.at(-1)!, piece)) {
      run.push(piece);
    } else {
      runs.push([piece]);
    }
  }
  // The starting vertex of a closed ring is arbitrary.
  if (runs.length > 1 && continuous(pieces.at(-1)!, pieces[0]!)) {
    runs[0]!.unshift(...runs.pop()!);
  }
  return runs;
};

const length = (run: readonly Stretch[]) => run.reduce((sum, piece) => sum + piece.lengthM, 0);

const midpoint = (run: readonly Stretch[]) => {
  let remaining = length(run) / 2;
  for (const { road, lengthM } of run) {
    if (remaining <= lengthM) {
      return at(road, remaining / lengthM);
    }
    remaining -= lengthM;
  }
};

// The SVG masks the full axes. A visible road need not run along the boundary.
const schemeRoads = (shape: OfferGeometry, roads: readonly Road[]) => {
  const { x, y, scale } = schemeFrame(shape.rings);
  const rx = mask.width / (2 * scale);
  const ry = mask.height / (2 * scale);
  return roads.filter((road) => intersectsBox(road, x, y, rx, ry));
};

export const measureFrontage = (
  shape: OfferGeometry,
  roads: readonly Road[],
  obstacles: readonly Segment[],
  unproject: (point: OfferPoint) => ParcelPosition,
  drawing: readonly Road[] = roads
): Frontage => {
  const xs = shape.sides.map((side) => side.start[0]);
  const ys = shape.sides.map((side) => side.start[1]);
  const west = Math.min(...xs) - MAX_AXIS_M;
  const east = Math.max(...xs) + MAX_AXIS_M;
  const south = Math.min(...ys) - MAX_AXIS_M;
  const north = Math.max(...ys) + MAX_AXIS_M;
  const nearby = ({ start, end }: Segment) =>
    Math.max(start[0], end[0]) >= west &&
    Math.min(start[0], end[0]) <= east &&
    Math.max(start[1], end[1]) >= south &&
    Math.min(start[1], end[1]) <= north;
  const axes = roads.filter(nearby);
  const barriers = obstacles.filter(nearby);
  const runs = shape.openRings
    .flatMap((ring) => runsOf(ring.flatMap((side) => facing(side, axes, barriers))))
    .filter((run) => length(run) >= MIN_RUN_M - EPS);
  const pieces = runs.flat();
  const longest = runs.sort((a, b) => length(b) - length(a))[0];
  const tied = longest && runs[1] && length(longest) - length(runs[1]) < EPS;
  const exit = tied ? undefined : longest && midpoint(longest);
  return {
    perimeterM: shape.sides.reduce((sum, side) => sum + side.lengthM, 0),
    roads: schemeRoads(shape, drawing),
    roadM: longest && length(pieces),
    asphaltM: longest && length(pieces.filter((piece) => piece.road.asphalt)),
    exit: exit && unproject(exit)
  };
};
