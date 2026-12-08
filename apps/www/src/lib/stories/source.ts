import { trimMarkdown } from '@/lib/content-source';

import { NewsStoryIdSchema } from './raw-schema';

export const storySourceId = (entry: string): string => {
  if (!entry.endsWith('.md') || entry.includes('/')) {
    throw new Error(
      `news story path "${entry}" must be a Markdown file directly under src/data/news/stories`
    );
  }

  const id = trimMarkdown(entry);
  if (!NewsStoryIdSchema.safeParse(id).success) {
    throw new Error(`news story path "${entry}" must use a lowercase slug`);
  }

  return id;
};
