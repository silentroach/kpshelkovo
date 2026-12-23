import * as z from 'zod/mini';

import { grantSchema } from './responses.ts';

export const callbackResponseSchema = z.strictObject({
  redirectUrl: z.url({ protocol: /^https$/ }),
  deletion: z.optional(z.union([z.literal('retry'), grantSchema]))
});
