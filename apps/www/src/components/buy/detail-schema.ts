import * as z from 'zod/mini';

import { PARCEL_CODE, PARCEL_STATUSES } from '@/lib/parcels/schema';

const point = z.tuple([z.number(), z.number()]);
const code = z.string().check(z.regex(PARCEL_CODE));
export const detailSchema = z.strictObject({
  code,
  labelM: point,
  sides: z.array(z.tuple([point, point, z.number()])),
  neighbors: z.array(z.tuple([code, z.array(z.array(point)), z.optional(z.enum(PARCEL_STATUSES))])),
  history: z.array(z.tuple([z.iso.date(), z.number().check(z.positive())]))
});
