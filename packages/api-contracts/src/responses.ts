import * as z from 'zod/mini';

export const grantSchema = z.string().check(z.regex(/^[\w-]{43}$/));

const identity = z.strictObject({
  pending: z.optional(z.literal(false)),
  firstName: z.optional(z.string()),
  lastName: z.optional(z.string()),
  avatarId: z.optional(z.string())
});

const pending = z.strictObject({ pending: z.literal(true) });
export const sessionSchema = z.union([identity, pending]);
const csrfToken = z.string().check(z.minLength(1));
export const csrfSchema = z.strictObject({ csrfToken });
export const profileSchema = z.union([
  z.extend(identity, {
    email: z.optional(z.string()),
    csrfToken
  }),
  z.extend(pending, { csrfToken })
]);

export const loginSchema = z.strictObject({
  authorizationUrl: z.url({ protocol: /^https$/, hostname: /^oauth\.yandex\.ru$/ })
});
