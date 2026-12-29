import * as z from 'zod/mini';

import { PARCEL_CODE, PARCEL_STATUSES } from '@/lib/parcels/schema';

const point = z.tuple([z.number(), z.number()]);
const code = z.string().check(z.regex(PARCEL_CODE));
const outlines = z.array(
  z.tuple([code, z.array(z.array(point)), z.optional(z.enum(PARCEL_STATUSES))])
);
export const detailSchema = z.strictObject({
  code,
  labelM: point,
  roads: z.optional(z.array(z.tuple([point, point, z.boolean()]))),
  available: z.optional(z.array(code)),
  wooded: z.optional(z.array(code)),
  forest: z.optional(
    z.strictObject({
      rings: z.array(z.array(point)),
      contacts: z.array(z.tuple([point, point, z.number(), z.int().check(z.nonnegative())]))
    })
  ),
  sides: z.array(z.tuple([point, point, z.number()])),
  neighbors: outlines,
  surroundings: z.optional(outlines),
  history: z.array(z.tuple([z.iso.date(), z.number().check(z.positive())]))
});
