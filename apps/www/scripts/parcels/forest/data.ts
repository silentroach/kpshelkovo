import { resolve } from 'node:path';

import { polygonLabelCoordinates } from '@shelkovo/geo';
import { readSavedParcels } from '@shelkovo/parcels/read';
import { z } from 'zod';

import { featureName } from '@/components/buy/format';
import type { EditorialPolygonGeometry } from '@/lib/geometry/editorial-types';
import { buildFrontages } from '@/lib/parcels/frontage';
import { mapRawParcel } from '@/lib/parcels/mapper';
import { buildOfferGeometry } from '@/lib/parcels/offer-geometry';
import { forestZones } from '@/lib/territory/forest';
import { shelkovoBoundary } from '@/lib/territory/shelkovo';

const rings = (geometry: EditorialPolygonGeometry) =>
  geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();

export const mapData = async (bounds: readonly string[]) => {
  const records = await readSavedParcels(
    resolve(import.meta.dirname, '../../../../../data/parcels')
  );
  const parcels = records.map(({ path, data, body }) =>
    mapRawParcel({ id: path.slice(0, -3), data, body })
  );
  const site = buildOfferGeometry(parcels);
  const { project } = site;
  const { network, roadPoint, banks } = buildFrontages(site);
  const longitude = z.coerce.number().min(-180).max(180);
  const latitude = z.coerce.number().min(-90).max(90);
  const extent = z
    .tuple([longitude, latitude, longitude, latitude])
    .refine(
      ([west, south, east, north]) => west < east && south < north,
      'Ожидаются запад, юг, восток, север'
    );
  const image = bounds.length ? extent.parse(bounds) : undefined;
  return {
    image: image && [project([image[0], image[3]]), project([image[2], image[1]])],
    boundary: shelkovoBoundary.map((ring) => ring.map(project)),
    roads: network.map(({ start, end }) => [roadPoint(start), roadPoint(end)]),
    water: banks,
    zones: forestZones.map(({ id, properties, geometry }) => ({
      id,
      properties,
      label: project(polygonLabelCoordinates(geometry)),
      rings: rings(geometry).map((ring) => ring.map(project))
    })),
    parcels: parcels.map(({ code, aliases, features }) => {
      const { rings, labelM } = site.byCode.get(code)!;
      return { code, aliases, features: features.map(featureName), rings, label: labelM };
    })
  };
};
