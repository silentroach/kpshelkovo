import { ownershipCloseSchema } from '@shelkovo/api-contracts/ownership';
import { z } from 'zod';

import { SettlementId } from './settlement-id.ts';

const parcelField = z.string().regex(/^\S+$/).nullable();

export const requestData = z
  .object({
    number: ownershipCloseSchema.shape.number,
    settlementId: z.uuidv7().toLowerCase(),
    code: parcelField,
    cadastralNumber: parcelField
  })
  .refine(({ settlementId, code, cadastralNumber }) =>
    settlementId === SettlementId.Shelkovo
      ? code !== null && cadastralNumber !== null
      : code === null && cadastralNumber === null
  );

const closable = { closedAt: z.date().nullable(), expiredAt: z.null() };

export const requestRow = requestData.and(
  z.discriminatedUnion('status', [
    z.object({ status: z.literal('pending'), decidedAt: z.null(), ...closable }),
    z.object({ status: z.literal('confirmed'), decidedAt: z.date(), ...closable }),
    z.object({
      status: z.enum(['rejected', 'revoked']),
      decidedAt: z.date(),
      closedAt: z.null(),
      expiredAt: z.date().nullable()
    })
  ])
);
