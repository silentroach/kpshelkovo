import { preprocessSiteMarkdownContent } from '@/lib/markdown/render';
import type { SiteMentionRegistry } from '@/lib/mentions';

import type { NewsStoryEntry } from './entry.types';
import { storyMarkdownUrl, storyUrl } from './routes';
import { storySourceId } from './source';
import type { NewsStory } from './types';

export const mapRawNewsStory = (
  entry: NewsStoryEntry,
  registry: SiteMentionRegistry
): NewsStory => {
  const id = storySourceId(`${entry.id}.md`);
  const body = preprocessSiteMarkdownContent(entry.body ?? '', `news story "${id}" body`, registry);
  if (!body.markdown) {
    throw new Error(`news story "${id}" body is required`);
  }

  const data = entry.data;
  const date = data.as_of;
  return {
    id,
    title: data.title,
    summary: data.summary,
    status: data.status,
    asOf: `${date.year}-${date.month}-${date.day}`,
    body: body.markdown,
    url: storyUrl(id),
    markdownUrl: storyMarkdownUrl(id)
  };
};
