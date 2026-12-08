import { z } from 'astro/zod';

const text = z.string().trim().min(1);

export const NewsStoryIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'story ID must be a lowercase slug');

export const RawNewsStorySchema = z
  .object({
    title: text,
    summary: text,
    status: z.enum(['ongoing', 'completed'])
  })
  .strict();

export type RawNewsStory = z.output<typeof RawNewsStorySchema>;
