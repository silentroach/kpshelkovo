import { createDisplayOffset, polygonLabelCoordinates } from '@shelkovo/geo';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

import displayConfig from '@/config/parcel-map.yaml?raw';
import { roundPosition } from '@/lib/geometry/coordinate-precision';

import { ParcelMapPublicSchema, type ParcelMapPublicDto } from './map-public-schema';
import { resolveParcelOfferSource } from './offers';
import type { ParcelPart } from './schema';
import type { Parcel, ParcelGeometry, ParcelsDataset } from './types';

const DisplayConfigSchema = z
  .object({ offset_east_m: z.number(), offset_north_m: z.number() })
  .strict();
const offset = DisplayConfigSchema.parse(parseYaml(displayConfig));

const mapGeometry = (parcel: Parcel): ParcelGeometry => {
  if (parcel.cadastralParts.length === 1) {
    return parcel.cadastralParts[0]!.geometry;
  }
  return {
    type: 'MultiPolygon',
    coordinates: parcel.cadastralParts.flatMap(({ geometry }) =>
      geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    )
  };
};

export const buildParcelMapPayload = (
  parcels: readonly Parcel[],
  config = offset,
  listings?: ParcelsDataset['listings']
): ParcelMapPublicDto => {
  const positions = parcels.flatMap((parcel) =>
    parcel.cadastralParts.flatMap(({ geometry }) =>
      geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2)
    )
  );
  const referenceLatitude = positions.length
    ? (Math.min(...positions.map(([, lat]) => lat)) +
        Math.max(...positions.map(([, lat]) => lat))) /
      2
    : 0;
  const shift = createDisplayOffset(config.offset_east_m, config.offset_north_m, referenceLatitude);

  return parcels.map((parcel) => {
    const sale = resolveParcelOfferSource(parcel, listings?.get(parcel.code));
    const geometry = mapGeometry(parcel);
    const labelGeometry =
      parcel.cadastralParts.length > 1
        ? parcel.cadastralParts.map(({ geometry }) => geometry)
        : geometry;
    const result = ParcelMapPublicSchema.element.safeParse({
      code: parcel.code,
      aliases: parcel.aliases.length ? parcel.aliases : undefined,
      part: parcel.part,
      status: parcel.status,
      area: sale ? parcel.areaM2 : undefined,
      price: sale?.source === 'developer' ? sale.latest?.price : undefined,
      house: sale ? sale.house : parcel.house,
      listing: sale?.source === 'private' ? { price: sale.price, url: sale.url } : undefined,
      multipleCadastralParcels: parcel.cadastralParts.length > 1 ? true : undefined,
      geometry:
        geometry.type === 'Polygon'
          ? {
              type: 'Polygon',
              coordinates: geometry.coordinates.map((ring) =>
                ring.map((position) => roundPosition(shift(position)))
              )
            }
          : {
              type: 'MultiPolygon',
              coordinates: geometry.coordinates.map((polygon) =>
                polygon.map((ring) => ring.map((position) => roundPosition(shift(position))))
              )
            },
      labelCoordinates: roundPosition(shift(polygonLabelCoordinates(labelGeometry)))
    });
    if (!result.success) {
      throw new Error(`invalid public geometry for parcel ${parcel.code}: ${result.error.message}`);
    }
    return result.data;
  });
};

export const splitParcelMapPayload = (
  payload: ParcelMapPublicDto
): Record<ParcelPart, ParcelMapPublicDto> => {
  const parts: Record<ParcelPart, ParcelMapPublicDto> = { shf: [], shv: [], shp: [], shr: [] };
  const seen = new Set<string>();

  for (const parcel of payload) {
    const part = parts[parcel.part];
    if (!part) {
      throw new Error(`unknown parcel part "${parcel.part}"`);
    }

    for (const code of [parcel.code, ...(parcel.aliases ?? [])]) {
      if (!code.startsWith(`${parcel.part.toUpperCase()}-`)) {
        throw new Error(`parcel code "${code}" does not belong to part "${parcel.part}"`);
      }
      if (seen.has(code)) {
        throw new Error(`duplicate parcel code "${code}"`);
      }
      seen.add(code);
    }
    part.push(parcel);
  }

  return {
    shf: ParcelMapPublicSchema.parse(parts.shf),
    shv: ParcelMapPublicSchema.parse(parts.shv),
    shp: ParcelMapPublicSchema.parse(parts.shp),
    shr: ParcelMapPublicSchema.parse(parts.shr)
  };
};
