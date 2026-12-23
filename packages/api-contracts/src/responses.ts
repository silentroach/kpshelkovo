import * as z from 'zod/mini';

export const sessionSchema = z.strictObject({
  firstName: z.optional(z.string()),
  lastName: z.optional(z.string()),
  avatarId: z.optional(z.string())
});

const csrfToken = z.string().check(z.minLength(1));
export const csrfSchema = z.strictObject({ csrfToken });
export const profileSchema = z.extend(sessionSchema, {
  email: z.optional(z.string()),
  csrfToken
});

export const loginSchema = z.strictObject({
  authorizationUrl: z.url({ protocol: /^https$/, hostname: /^oauth\.yandex\.ru$/ })
});
