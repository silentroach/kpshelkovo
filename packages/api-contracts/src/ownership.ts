import * as z from 'zod/mini';

export const maxOwnershipItems = 100;

const code = z.string().check(z.maxLength(32), z.regex(/^SH[RFVP]-[A-Z]+\d+$/));
const cadastralNumber = z.string().check(z.maxLength(40), z.regex(/^\d{2}:\d{2}:\d{6,7}:\d+$/));
const version = z.string().check(z.regex(/^[a-f0-9]{16}$/));
const number = z.string().check(z.regex(/^[A-HJKM-NP-Z2-9]{6}$/));
const settlementId = z.uuidv7();
const name = z.string().check(z.minLength(1));

const selection = z.union([
  z.strictObject({ code, version }),
  z.strictObject({ code, cadastralNumber })
]);
const batch = <T extends z.ZodMiniType>(item: T) =>
  z.array(item).check(z.minLength(1), z.maxLength(maxOwnershipItems));

export const ownershipSubmissionSchema = z.union([
  z.strictObject({ parcels: batch(selection) }),
  z.strictObject({ settlements: batch(settlementId) })
]);
export const ownershipCloseSchema = z.strictObject({ number });
export const ownershipParcelQuerySchema = z.strictObject({ code });

const position = z.strictObject({ code, aliases: z.array(code) });
const part = z.strictObject({
  cadastralNumber,
  areaM2: z.optional(z.number().check(z.positive()))
});
const parcel = z.union([
  z.extend(position, { version }),
  z.extend(position, { parts: z.array(part).check(z.minLength(2)) })
]);
export const ownershipParcelResultSchema = z.strictObject({ parcel: z.optional(parcel) });
const target = z.union([
  z.strictObject({
    code,
    cadastralNumber: z.optional(cadastralNumber),
    missing: z.optional(z.literal(true))
  }),
  z.strictObject({ settlementId, name })
]);
const request = z.union([
  z.strictObject({ number, target, status: z.enum(['pending', 'confirmed']) }),
  z.strictObject({
    number,
    target,
    status: z.enum(['rejected', 'revoked']),
    decidedAt: z.iso.datetime()
  })
]);

export const ownershipListSchema = z.strictObject({
  shelkovoEnabled: z.boolean(),
  exhaustedCodes: z.array(code),
  settlements: z.array(z.strictObject({ id: settlementId, name })),
  requests: z.array(request)
});
export const ownershipResultsSchema = z.strictObject({
  results: batch(
    z.union([
      z.strictObject({ outcome: z.enum(['created', 'existing']), number }),
      z.strictObject({ outcome: z.literal('unavailable') })
    ])
  )
});

export type OwnershipSelection = z.infer<typeof selection>;
export type OwnershipSubmission = z.infer<typeof ownershipSubmissionSchema>;
export type OwnershipParcel = z.infer<typeof parcel>;
export type OwnershipParcelResult = z.infer<typeof ownershipParcelResultSchema>;
export type OwnershipRequest = z.infer<typeof request>;
export type OwnershipList = z.infer<typeof ownershipListSchema>;
export type OwnershipResults = z.infer<typeof ownershipResultsSchema>;
