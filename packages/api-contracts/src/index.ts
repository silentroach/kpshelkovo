import { z } from 'zod';

export const okResponseSchema = z.strictObject({ status: z.literal('ok') });
export const unavailableResponseSchema = z.strictObject({ status: z.literal('unavailable') });

export const sessionResponseSchema = z.strictObject({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  avatarId: z.string().optional()
});

export const csrfResponseSchema = z.strictObject({ csrfToken: z.string().min(1) });
export const loginResponseSchema = z.strictObject({
  authorizationUrl: z.url({ protocol: /^https$/, hostname: /^oauth\.yandex\.ru$/ })
});
export const callbackResponseSchema = z.strictObject({
  redirectUrl: z.url({ protocol: /^https$/ })
});

export const profileResponseSchema = sessionResponseSchema.extend({
  email: z.string().optional(),
  csrfToken: csrfResponseSchema.shape.csrfToken
});
