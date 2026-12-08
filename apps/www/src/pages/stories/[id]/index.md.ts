import type { APIRoute, GetStaticPaths, InferGetStaticPropsType } from 'astro';

import { createMarkdownResponse } from '@/lib/markdown/response';
import { loadNewsData } from '@/lib/news/load';
import { buildStoryPages } from '@/lib/stories/chronology';
import { buildStoryMarkdown } from '@/lib/stories/markdown';

export const prerender = true;

export const getStaticPaths = (async () => {
  const data = await loadNewsData();
  return buildStoryPages(data.stories, data.articles).map((page) => ({
    params: { id: page.story.id },
    props: { page }
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<InferGetStaticPropsType<typeof getStaticPaths>> = ({ props }) =>
  createMarkdownResponse(buildStoryMarkdown(props.page));
