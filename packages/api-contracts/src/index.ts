import { z } from 'zod';

export const okResponseSchema = z.strictObject({ status: z.literal('ok') });
export const unavailableResponseSchema = z.strictObject({ status: z.literal('unavailable') });
