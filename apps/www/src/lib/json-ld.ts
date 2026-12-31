import {
  assembleGraph,
  buildBreadcrumbList,
  buildSiteNavigationElement,
  buildWebPage,
  buildWebSite,
  makeIds,
  type WebPageType
} from '@jdevalk/seo-graph-core';
import { SHELKOVO_SITE_ALTERNATE_NAMES, SHELKOVO_SITE_NAME, type SchemaDoc } from '@shelkovo/seo';

import { absoluteUrl } from '@/lib/site';
import { siteNavigation, siteNavigationLabel } from '@/lib/site-navigation';

import type {
  BreadcrumbLink,
  CollectionPageInput,
  ListEntry,
  PageEntity,
  PageInput
} from './json-ld-types';

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';
const siteUrl = absoluteUrl('/');
export const ids = makeIds({ siteUrl });

export const siteSchema = () => {
  const publisher = {
    '@type': 'Organization',
    '@id': ids.organization('publisher'),
    name: SHELKOVO_SITE_NAME,
    url: siteUrl
  };
  const website = buildWebSite(
    {
      name: SHELKOVO_SITE_NAME,
      alternateName: SHELKOVO_SITE_ALTERNATE_NAMES,
      url: siteUrl,
      inLanguage: LANG,
      publisher: { '@id': publisher['@id'] }
    },
    ids
  );
  return { website, publisher, ids };
};

export const homeSchema = () => {
  const { website, publisher } = siteSchema();
  const navigation = buildSiteNavigationElement(
    {
      name: siteNavigationLabel,
      isPartOf: { '@id': ids.website },
      items: siteNavigation.flatMap((item) =>
        (item.kind === 'group' ? item.links : [item]).map(({ name, href }) => ({
          name,
          url: absoluteUrl(href)
        }))
      )
    },
    ids
  );
  return assembleGraph([
    website,
    { ...publisher, alternateName: SHELKOVO_SITE_ALTERNATE_NAMES },
    navigation
  ]);
};

export const breadcrumbListSchema = (links: readonly BreadcrumbLink[]) => {
  const items = links.map(({ name, url }) => ({ name, url: absoluteUrl(url) }));
  const page = items.at(-1);
  if (!page) {
    throw new Error('Breadcrumbs must include the current page');
  }

  return {
    '@context': CONTEXT,
    ...buildBreadcrumbList({ url: page.url, items }, ids)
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
  entity?: PageEntity | readonly PageEntity[]
): readonly SchemaDoc[] => {
  const url = absoluteUrl(input.url);
  const breadcrumb = input.breadcrumbs?.length
    ? breadcrumbListSchema(input.breadcrumbs)
    : undefined;
  const entities: readonly PageEntity[] = !entity ? [] : Array.isArray(entity) ? entity : [entity];
  const references = entities.map((item) => ({ '@id': item['@id'] }));
  const page = buildWebPage(
    {
      name: input.name,
      description: input.description,
      url,
      inLanguage: LANG,
      isPartOf: { '@id': ids.website },
      breadcrumb: breadcrumb?.['@id'] ? { '@id': breadcrumb['@id'] } : undefined,
      mainEntity: Array.isArray(entity) && references.length ? references : references[0]
    },
    ids,
    type
  );
  const docs: SchemaDoc[] = [{ '@context': CONTEXT, ...page, ...fields }, ...entities];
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
