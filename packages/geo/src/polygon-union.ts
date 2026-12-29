import { intersection, union } from 'polyclip-ts';

import type { PolygonCoordinates, PolygonGeometry } from './types.ts';

const mutablePolygon = (polygon: PolygonCoordinates) =>
  polygon.map((ring) => ring.map(([x, y]): [number, number] => [x, y]));

export const intersectPolygons = (
  a: PolygonCoordinates,
  b: PolygonCoordinates
): readonly PolygonCoordinates[] => intersection(mutablePolygon(a), mutablePolygon(b));

/** Unions polygon geometries without changing their source coordinates. */
export const unionPolygonGeometries = (geometries: readonly PolygonGeometry[]): PolygonGeometry => {
  const polygons = geometries.flatMap((geometry) =>
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  );

  if (polygons.length === 0) {
    return { type: 'MultiPolygon', coordinates: [] };
  }

  const result = union(polygons.map(mutablePolygon));

  return { type: 'MultiPolygon', coordinates: result };
};
