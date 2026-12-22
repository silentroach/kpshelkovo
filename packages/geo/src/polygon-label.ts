import polylabel from 'polylabel';

import { isStrictlyInsidePolygon } from './line-clip.ts';
import { fromWebMercator, toWebMercator } from './mercator.ts';
import { unionPolygonGeometries } from './polygon-union.ts';
import type { PolygonGeometry, PolygonPosition } from './types.ts';

const PRECISION_M = 0.1;

const isGeometryArray = (
  geometry: PolygonGeometry | readonly PolygonGeometry[]
): geometry is readonly PolygonGeometry[] => Array.isArray(geometry);

const boundingBoxCenter = (ring: readonly PolygonPosition[]): PolygonPosition => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2];
};

/** Prefer the interior bounding-box centre of a connected group; otherwise maximise clearance. */
export const polygonLabelCoordinates = (
  geometry: PolygonGeometry | readonly PolygonGeometry[]
): PolygonPosition => {
  const merge = isGeometryArray(geometry);
  const shape = merge ? unionPolygonGeometries(geometry) : geometry;
  const polygons = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
  const isConnectedGroup = merge && geometry.length > 1 && polygons.length === 1;
  let best: ReturnType<typeof polylabel> | undefined;

  for (const polygon of polygons) {
    const projected = polygon.map((ring) =>
      ring.map((position): [number, number] => [...toWebMercator(position)])
    );
    if (isConnectedGroup) {
      const center = boundingBoxCenter(projected[0]!);
      if (isStrictlyInsidePolygon(projected, center)) {
        return fromWebMercator(center);
      }
    }

    const candidate = polylabel(projected, PRECISION_M);
    if (!best || candidate.distance > best.distance) {
      best = candidate;
    }
  }

  if (!best || best.distance <= 0) {
    throw new Error('Polygon has no interior label position');
  }
  return fromWebMercator(best);
};
