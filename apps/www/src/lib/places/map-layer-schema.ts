import { z } from 'zod';

import { RoadMapPublicSchema } from '@/lib/roads/map-public-schema';

import { PlaceMapPublicItemSchema } from './map-public-schema';
import { PLACE_MAP_LAYERS, PLACE_SLUG, PLACE_TIME, PLACE_WEEKDAYS } from './schema';

const runtimeHours = z.strictObject({
  description: z.string().optional(),
  periods: z
    .array(
      z.strictObject({
        days: z.array(z.enum(PLACE_WEEKDAYS)).min(1),
        opensAt: z.string().regex(PLACE_TIME),
        closesAt: z.string().regex(PLACE_TIME)
      })
    )
    .min(1)
});

const interactivePlace = PlaceMapPublicItemSchema.safeExtend({
  showGeometryByDefault: z.boolean().optional(),
  closure: z
    .strictObject({
      initialClosed: z.boolean(),
      changes: z
        .array(z.strictObject({ at: z.int(), closed: z.boolean() }))
        .min(1)
        .optional(),
      openingHours: runtimeHours.optional()
    })
    .optional()
});

export const PlaceMapBasePayloadSchema = z.strictObject({
  places: z.array(interactivePlace),
  placeLayers: z.partialRecord(z.enum(PLACE_MAP_LAYERS), z.array(z.string().regex(PLACE_SLUG)))
});

export const PlaceMapLayerPayloadSchema = z.strictObject({
  places: z.array(interactivePlace),
  roads: RoadMapPublicSchema.optional()
});
