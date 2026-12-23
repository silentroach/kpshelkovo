import * as z from 'zod/mini';

export const callbackResponseSchema = z.strictObject({
  redirectUrl: z.url({ protocol: /^https$/ })
});
