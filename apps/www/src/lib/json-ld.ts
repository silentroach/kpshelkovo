import {
  buildBreadcrumbList,
  buildWebPage,
  buildWebSite,
  makeIds,
  type WebPageType
} from '@jdevalk/seo-graph-core';
import { SHELKOVO_SITE_ALTERNATE_NAMES, SHELKOVO_SITE_NAME, type SchemaDoc } from '@shelkovo/seo';

import { absoluteUrl } from '@/lib/site';

import type { BreadcrumbLink, CollectionPageInput, ListEntry, PageInput } from './json-ld-types';

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';

export const siteSchema = () => {
  const url = absoluteUrl('/');
  const ids = makeIds({ siteUrl: url });
  const publisher = {
    '@type': 'Organization',
    '@id': `${url}#organization`,
    name: SHELKOVO_SITE_NAME,
    url
  };
  const website = buildWebSite(
    {
      name: SHELKOVO_SITE_NAME,
      alternateName: SHELKOVO_SITE_ALTERNATE_NAMES,
      url,
      inLanguage: LANG,
      publisher: { '@id': publisher['@id'] }
    },
    ids
  );
  return { website, publisher, ids };
};

export const homeSchema = (): readonly SchemaDoc[] => {
  const { website, publisher } = siteSchema();
  return [
    { '@context': CONTEXT, ...website },
    { '@context': CONTEXT, ...publisher, alternateName: SHELKOVO_SITE_ALTERNATE_NAMES }
  ];
};

export const breadcrumbListSchema = (links: readonly BreadcrumbLink[]) => {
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

const itemListSchema = (url: string, items: readonly ListEntry[]) => ({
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

export const pageSchema = (
  type: WebPageType,
  input: PageInput,
  fields: SchemaDoc = {},
  entity?: SchemaDoc & { readonly '@id': string }
): readonly SchemaDoc[] => {
  const url = absoluteUrl(input.url);
  const ids = makeIds({ siteUrl: absoluteUrl('/') });
  const breadcrumb = input.breadcrumbs?.length
    ? breadcrumbListSchema(input.breadcrumbs)
    : undefined;
  const page = buildWebPage(
    {
      name: input.name,
      description: input.description,
      url,
      inLanguage: LANG,
      isPartOf: { '@id': ids.website },
      breadcrumb: breadcrumb?.['@id'] ? { '@id': breadcrumb['@id'] } : undefined,
      mainEntity: entity ? { '@id': entity['@id'] } : undefined
    },
    ids,
    type
  );
  const docs: SchemaDoc[] = [{ '@context': CONTEXT, ...page, ...fields }];
  if (entity) {
    docs.push(entity);
  }
  if (breadcrumb) {
    docs.push(breadcrumb);
  }
  return docs;
};

export const collectionPageSchema = (input: CollectionPageInput): readonly SchemaDoc[] => {
  const list = input.items?.length
    ? itemListSchema(absoluteUrl(input.url), input.items)
    : undefined;
  return pageSchema('CollectionPage', input, {}, list);
};
