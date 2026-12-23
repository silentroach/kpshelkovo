import * as z from 'zod/mini';

export { callbackResponseSchema } from './callback.ts';
export {
  csrfSchema as csrfResponseSchema,
  loginSchema as loginResponseSchema,
  profileSchema as profileResponseSchema,
  sessionSchema as sessionResponseSchema
} from './responses.ts';

export const okResponseSchema = z.strictObject({ status: z.literal('ok') });
export const unavailableResponseSchema = z.strictObject({ status: z.literal('unavailable') });
