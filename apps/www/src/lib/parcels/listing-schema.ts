import { z } from 'astro/zod';

import { PARCEL_CADASTRAL_NUMBER, PARCEL_CODE } from './schema.ts';

export const ParcelListingsSchema = z.array(
  z.strictObject({
    parcel: z.string().regex(PARCEL_CODE),
    cadastral_numbers: z.array(z.string().regex(PARCEL_CADASTRAL_NUMBER)).nonempty(),
    price: z.int().positive(),
    url: z.url({ protocol: /^https$/ }).startsWith('https://'),
    published_on: z.iso.date(),
    house: z.strictObject({ area_m2: z.number().positive().optional() }).optional()
  })
);
