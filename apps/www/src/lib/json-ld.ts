import { buildBreadcrumbList, makeIds } from '@jdevalk/seo-graph-core';
import type { SchemaDoc } from '@shelkovo/seo';

import { absoluteUrl } from '@/lib/site';

import type { BreadcrumbLink, CollectionPageInput, ListEntry } from './json-ld-types';

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';

export const breadcrumbListSchema = (links: readonly BreadcrumbLink[]): SchemaDoc => {
  const items = links.map(({ name, url }) => ({ name, url: absoluteUrl(url) }));
  const page = items.at(-1);
  if (!page) {
    throw new Error('Breadcrumbs must include the current page');
  }

  return {
    '@context': CONTEXT,
    ...buildBreadcrumbList({ url: page.url, items }, makeIds({ siteUrl: absoluteUrl('/') }))
  };
};

const itemListSchema = (url: string, items: readonly ListEntry[]): SchemaDoc => ({
  '@context': CONTEXT,
  '@type': 'ItemList',
  '@id': `${url}#items`,
  url,
  numberOfItems: items.length,
  itemListElement: items.map((entry, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: entry.name,
    item: entry.url ? absoluteUrl(entry.url) : entry.entity
  }))
});

export const collectionPageSchema = (input: CollectionPageInput): readonly SchemaDoc[] => {
  const url = absoluteUrl(input.url);
  const list = input.items?.length ? itemListSchema(url, input.items) : undefined;
  const docs: SchemaDoc[] = [
    {
      '@context': CONTEXT,
      '@type': 'CollectionPage',
      name: input.name,
      description: input.description,
      url,
      inLanguage: LANG,
      mainEntity: list ? { '@id': list['@id'] } : undefined
    }
  ];

  if (list) {
    docs.push(list);
  }

  if (input.breadcrumbs?.length) {
    docs.push(breadcrumbListSchema(input.breadcrumbs));
  }

  return docs;
};
