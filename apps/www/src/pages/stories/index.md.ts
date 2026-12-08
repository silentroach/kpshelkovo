import type { APIRoute } from 'astro';

import { createMarkdownResponse } from '@/lib/markdown/response';
import { loadNewsData } from '@/lib/news/load';
import { buildStoryPages } from '@/lib/stories/chronology';
import { buildStoriesMarkdown } from '@/lib/stories/markdown';

export const prerender = true;

export const GET: APIRoute = async () => {
  const data = await loadNewsData();
  return createMarkdownResponse(buildStoriesMarkdown(buildStoryPages(data.stories, data.articles)));
};
