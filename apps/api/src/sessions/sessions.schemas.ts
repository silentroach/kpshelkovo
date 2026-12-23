import { z } from 'zod';

const secret = z.base64url().length(43);

export const session = z.strictObject({
  id: z.string().min(1),
  version: z.int().nonnegative(),
  csrfToken: secret,
  issuedAt: z.int().positive()
});

export const attempt = z.strictObject({
  verifier: secret,
  returnTo: z.string().min(1),
  deletion: z.string().length(64).optional()
});
