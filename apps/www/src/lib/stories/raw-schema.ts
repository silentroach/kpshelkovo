import { z } from 'astro/zod';

import { contentDateSchema } from '@/lib/content-date';

const text = z.string().trim().min(1);

export const NewsStoryIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'story ID must be a lowercase slug');

export const RawNewsStorySchema = z
  .object({
    title: text,
    summary: text,
    status: z.enum(['ongoing', 'completed']),
    as_of: contentDateSchema('as_of').refine(
      (date) => !date.hasTime,
      'as_of must be a date without time'
    )
  })
  .strict();

export type RawNewsStory = z.output<typeof RawNewsStorySchema>;
