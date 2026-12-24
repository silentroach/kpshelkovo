import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

export const loginQuery = z.strictObject({ returnTo: z.string().max(4096).optional() });
export const logoutQuery = z.strictObject({ all: z.enum(['true', 'false']).optional() });
export const deletionForm = z.strictObject({ grant: z.base64url().length(43) });
const state = z.string().min(1).max(256);
export const confirmation = z.union([
  z.strictObject({ state, code: z.string().min(1).max(2048) }),
  z.strictObject({ state, error: z.string().min(1).max(256) })
]);

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  public constructor(private readonly schema: z.core.$ZodType<T>) {}

  public transform(value: unknown): T {
    const result = z.safeParse(this.schema, value);
    if (!result.success) {
      throw new BadRequestException();
    }
    return result.data;
  }
}
