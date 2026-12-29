import { calculateDistance, polygonLabelCoordinates, unionPolygonGeometries } from '@shelkovo/geo';

import { roundPosition } from '../geometry/coordinate-precision.ts';
import type {
  BoundaryEdge,
  Interval,
  MeasuredSide,
  OfferGeometry,
  OfferPoint,
  OpenStretch
} from './offer-geometry-types';
import type { Parcel, ParcelPosition } from './types';

export type { OfferGeometry, OfferNeighbor, OfferPoint } from './offer-geometry-types';

const TOLERANCE_M = 0.005;
const METRES_PER_DEGREE = calculateDistance(0, 0, 1, 0) * 1000;

const outline = (parcel: Parcel) => {
  const parts = parcel.cadastralParts.map(({ geometry }) => geometry);
  const single = parts.length === 1 && parts[0]!.type === 'Polygon';
  const shape = single ? parts[0]! : unionPolygonGeometries(parts);
  const polygons = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
  const label = roundPosition(polygonLabelCoordinates(parts.length > 1 ? parts : shape));
  return { code: parcel.code, polygons, label };
};

const edgesOf = (code: string, ring: readonly OfferPoint[]): BoundaryEdge[] => {
  const edges: BoundaryEdge[] = [];
  for (let i = 1; i < ring.length; i++) {
    const start = ring[i - 1]!;
    const end = ring[i]!;
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (!length) {
      continue;
    }
    edges.push({
      code,
      start,
      end,
      lengthM: length,
      minX: Math.min(start[0], end[0]),
      maxX: Math.max(start[0], end[0]),
      contacts: new Map()
    });
  }
  return edges;
};

// Check separation only over the common interval: the sides can diverge
// beyond it, even when both are longer than their shared boundary.
export const contact = (edge: MeasuredSide, other: MeasuredSide): Interval | undefined => {
  const [x, y] = edge.start;
  const ux = (edge.end[0] - x) / edge.lengthM;
  const uy = (edge.end[1] - y) / edge.lengthM;
  const along = ([a, b]: OfferPoint) => (a - x) * ux + (b - y) * uy;
  const a = along(other.start);
  const b = along(other.end);
  const start = Math.max(0, Math.min(a, b));
  const end = Math.min(edge.lengthM, Math.max(a, b));
  // A vertex within tolerance can project a few millimetres onto a crossing side.
  if (end - start <= TOLERANCE_M) {
    return;
  }
  const dx = other.end[0] - other.start[0];
  const dy = other.end[1] - other.start[1];
  const distance = (t: number) =>
    Math.abs((x + t * ux - other.start[0]) * dy - (y + t * uy - other.start[1]) * dx) /
    other.lengthM;
  if (distance(start) > TOLERANCE_M || distance(end) > TOLERANCE_M) {
    return;
  }
  return [start, end];
};

const record = (edge: BoundaryEdge, code: string, interval: Interval) => {
  const intervals = edge.contacts.get(code);
  if (intervals) {
    intervals.push(interval);
  } else {
    edge.contacts.set(code, [interval]);
  }
};

const findContacts = (edges: BoundaryEdge[]) => {
  edges.sort((a, b) => a.minX - b.minX);
  for (const [i, edge] of edges.entries()) {
    for (let j = i + 1; j < edges.length; j++) {
      const other = edges[j]!;
      if (other.minX > edge.maxX + TOLERANCE_M) {
        break;
      }
      if (edge.code === other.code) {
        continue;
      }
      const left = contact(edge, other);
      if (!left) {
        continue;
      }
      const right = contact(other, edge);
      if (!right) {
        continue;
      }
      record(edge, other.code, left);
      record(other, edge.code, right);
    }
  }
};

export const pointAlong = ({ start, end, lengthM }: MeasuredSide, s: number): OfferPoint => [
  start[0] + ((end[0] - start[0]) * s) / lengthM,
  start[1] + ((end[1] - start[1]) * s) / lengthM
];

const openSides = (edges: readonly BoundaryEdge[], all: readonly BoundaryEdge[]) => {
  const outward = -Math.sign(
    edges.reduce((sum, { start, end }) => sum + start[0] * end[1] - start[1] * end[0], 0)
  );
  const sides: OpenStretch[] = [];
  for (const edge of edges) {
    const { lengthM, contacts } = edge;
    let from = 0;
    const intervals = Array.from(contacts.values()).flat();
    intervals.push([lengthM, lengthM]);
    for (const [a, b] of intervals.sort(([a], [b]) => a - b)) {
      if (a - from > TOLERANCE_M) {
        sides.push({
          side: all.indexOf(edge),
          start: pointAlong(edge, from),
          end: pointAlong(edge, a),
          lengthM: a - from,
          outward
        });
      }
      from = Math.max(from, b);
    }
  }
  return sides;
};

export const mergeIntervals = (intervals: Interval[]) => {
  const merged: Interval[] = [];
  for (const [start, end] of intervals.sort(([a], [b]) => a - b)) {
    const previous = merged.at(-1);
    if (previous && previous[1] >= start) {
      merged[merged.length - 1] = [previous[0], Math.max(previous[1], end)];
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
};

const unionLength = (intervals: Interval[]) =>
  mergeIntervals(intervals).reduce((sum, [a, b]) => sum + (b - a), 0);

const adjacency = (edges: readonly BoundaryEdge[]) => {
  const lengths = new Map<string, number>();
  for (const edge of edges) {
    for (const [code, intervals] of edge.contacts) {
      lengths.set(code, (lengths.get(code) ?? 0) + unionLength(intervals));
    }
  }
  // Ignore floating-point noise at exactly one metre.
  const neighbors = Array.from(lengths, ([code, lengthM]) => ({ code, lengthM }))
    .filter(({ lengthM }) => lengthM > 1 + 1e-9)
    .sort((a, b) => a.code.localeCompare(b.code));
  let sharedBoundaryM = 0;
  for (const edge of edges) {
    sharedBoundaryM += unionLength(neighbors.flatMap(({ code }) => edge.contacts.get(code) ?? []));
  }
  return { neighbors, sharedBoundaryM };
};

const offerProjection = (outlines: readonly Pick<OfferGeometry, 'label'>[]) => {
  const latitudes = outlines.map(({ label }) => label[1]);
  const latitude = outlines.length ? (Math.min(...latitudes) + Math.max(...latitudes)) / 2 : 0;
  const longitude = outlines.length ? Math.min(...outlines.map(({ label }) => label[0])) : 0;
  const eastScale = METRES_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);
  const project = ([lng, lat]: ParcelPosition): OfferPoint => [
    (lng - longitude) * eastScale,
    (lat - latitude) * METRES_PER_DEGREE
  ];
  const unproject = ([x, y]: OfferPoint): ParcelPosition =>
    roundPosition([longitude + x / eastScale, latitude + y / METRES_PER_DEGREE]);
  return { project, unproject };
};

export const buildOfferGeometry = (parcels: readonly Parcel[]) => {
  const outlines = parcels.map(outline);
  const { project, unproject } = offerProjection(outlines);
  const shapes = outlines.map(({ code, polygons, label }) => {
    const projected = polygons.map((polygon) => polygon.map((ring) => ring.map(project)));
    const boundaries = projected.map((polygon) => polygon.map((ring) => edgesOf(code, ring)));
    return {
      code,
      label,
      rings: projected.flat(),
      exterior: boundaries.map((polygon) => polygon[0]!),
      edges: boundaries.flat(2)
    };
  });
  findContacts(shapes.flatMap(({ edges }) => edges));
  const byCode = new Map<string, OfferGeometry>(
    shapes.map(({ code, label, rings, edges, exterior }) => [
      code,
      {
        label,
        labelM: project(label),
        rings,
        openRings: exterior.map((ring) => openSides(ring, edges)),
        sides: edges.map(({ start, end, lengthM }) => ({ start, end, lengthM })),
        ...adjacency(edges)
      }
    ])
  );
  return { byCode, project, unproject };
};
