import { z } from 'astro/zod';

import { PARCEL_CADASTRAL_NUMBER, ParcelPriceHistorySchema } from './schema.ts';

export const observationDate = z.iso.date();
export const publicationsSchema = z.array(
  z.strictObject({
    archived: z.literal(true).optional(),
    numbers: z.array(z.string().regex(PARCEL_CADASTRAL_NUMBER)).nonempty(),
    genplan: z
      .strictObject({ history: ParcelPriceHistorySchema.nonempty(), house: z.boolean() })
      .optional(),
    series: z
      .array(
        z.strictObject({
          published_on: observationDate,
          closed: z.literal(true).optional(),
          house: z.literal(true).optional(),
          observations: z
            .array(z.strictObject({ on: observationDate, price: z.int().positive() }))
            .nonempty()
        })
      )
      .default([])
  })
);
