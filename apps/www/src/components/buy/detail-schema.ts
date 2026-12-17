import * as z from 'zod/mini';

import { PARCEL_CODE, PARCEL_STATUSES } from '@/lib/parcels/schema';

const point = z.tuple([z.number(), z.number()]);
const code = z.string().check(z.regex(PARCEL_CODE));
export const detailSchema = z.strictObject({
  code,
  labelM: point,
  sides: z.array(z.strictObject({ start: point, end: point, lengthM: z.number() })),
  neighbors: z.array(
    z.strictObject({
      code,
      status: z.optional(z.enum(PARCEL_STATUSES)),
      lengthM: z.number(),
      rings: z.array(z.array(point)),
      labelM: point
    })
  ),
  history: z.array(z.strictObject({ on: z.iso.date(), price: z.number().check(z.positive()) }))
});
