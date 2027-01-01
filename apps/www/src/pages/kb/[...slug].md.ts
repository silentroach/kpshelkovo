import type { APIRoute, GetStaticPaths } from 'astro';

import { loadKbPages } from '@/lib/kb/load';
import { buildKbPageMarkdown } from '@/lib/kb/markdown';
import { loadEditorialMapResolverForMarkdown } from '@/lib/markdown/editorial-map-resolver-load';
import { createMarkdownResponse } from '@/lib/markdown/response';

export const prerender = true;

export const getStaticPaths = (async () => {
  const pages = await loadKbPages();

  return pages
    .filter((page) => page.routeSlug)
    .map((page) => ({ params: { slug: page.routeSlug } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const routeSlug = params.slug;
  const pages = await loadKbPages();
  const page = pages.find((item) => item.routeSlug === routeSlug);

  if (!page) {
    throw new Error(routeSlug ? `kb page "${routeSlug}" not found` : 'kb root page not found');
  }

  const resolver = await loadEditorialMapResolverForMarkdown(page.body, page.canonical);
  return createMarkdownResponse(buildKbPageMarkdown(page, resolver));
};
