import { isSimpleClosedRing } from '@shelkovo/geo';
import { z } from 'zod';

import source from '@/data/territory/forest.geojson?raw';
import { RawPolygonGeometrySchema } from '@/lib/geometry/raw-polygon-schema';

const zone = z.object({
  type: z.literal('Feature'),
  id: z.string().regex(/^\d{2,}$/),
  properties: z.object({
    name: z.string().trim().min(1),
    note: z.string(),
    status: z.enum(['accepted', 'review']),
    location: z.enum(['inside', 'edge', 'outside'])
  }),
  geometry: RawPolygonGeometrySchema
});

const collection = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(zone).min(1)
});

export const forestZones = collection.parse(JSON.parse(source)).features;
const ids = new Set<string>();

export const forestPolygons = forestZones.flatMap(({ id, geometry, properties }) => {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (ids.has(id) || !polygons.every((polygon) => polygon.every(isSimpleClosedRing))) {
    throw new Error(`forest.geojson: duplicate ID or invalid ring in zone ${id}`);
  }
  ids.add(id);
  return properties.status === 'accepted' && properties.location !== 'outside' ? polygons : [];
});
