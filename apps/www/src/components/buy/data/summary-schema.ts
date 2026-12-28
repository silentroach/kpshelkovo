import * as z from 'zod/mini';

import {
  PARCEL_CADASTRAL_NUMBER,
  PARCEL_CODE,
  PARCEL_FEATURES,
  PARCEL_PARTS
} from '@/lib/parcels/schema';

const code = z.string().check(z.regex(PARCEL_CODE));
const positive = z.number().check(z.positive());
const price = z.int().check(z.positive());
const area = z.optional(positive);
const house = z.optional(z.strictObject({ area }));
const date = z.iso.date();
const meters = z.number().check(z.nonnegative());

const summary = z.strictObject({
  parcel: z.strictObject({
    code,
    aliases: z.optional(z.array(code)),
    part: z.enum(PARCEL_PARTS),
    features: z.array(z.enum(PARCEL_FEATURES)),
    area,
    cadastral: z
      .string()
      .check(
        z.refine((value) =>
          value.split(',').every((number) => PARCEL_CADASTRAL_NUMBER.test(number))
        )
      )
  }),
  offer: z.union([
    z.strictObject({
      source: z.literal('developer'),
      status: z.enum(['available', 'reserved']),
      price,
      secondarySale: z.optional(z.literal(true)),
      house,
      lastChange: z.optional(z.tuple([date, z.number(), z.number()]))
    }),
    z.strictObject({
      source: z.literal('private'),
      price,
      url: z.url({ protocol: /^https$/ }).check(z.startsWith('https://')),
      publishedOn: date,
      house
    })
  ]),
  scheme: z.strictObject({
    rings: z.array(z.array(z.tuple([z.number(), z.number()]))),
    sharedBoundary: z.number(),
    soldCount: z.number(),
    neighbors: z.number()
  }),
  unitPrice: z.optional(positive),
  similarCodes: z.optional(z.array(code)),
  access: z.optional(
    z.strictObject({
      perimeterM: meters,
      roadM: z.optional(meters),
      asphaltM: z.optional(meters),
      fullyPaved: z.boolean(),
      walks: z.array(z.tuple([z.string(), meters]))
    })
  ),
  comparison: z.optional(
    z.strictObject({
      codes: z.array(z.string().check(z.regex(/^[A-Z]+[0-9]+$/))),
      median: positive,
      difference: z.number(),
      percent: z.number()
    })
  ),
  checkpoints: z.record(z.string(), z.tuple([meters, z.optional(meters), z.optional(meters)]))
});

export const buySnapshotSchema = z.strictObject({
  destinations: z.record(z.string(), z.strictObject({ name: z.string(), category: z.string() })),
  checkpoints: z.record(z.string(), z.strictObject({ name: z.string(), open: z.boolean() })),
  rows: z.array(summary)
});
