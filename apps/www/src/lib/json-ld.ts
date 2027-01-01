import {
  type GraphEntity,
  buildBreadcrumbList,
  buildImageObject,
  buildSiteNavigationElement,
  buildWebPage,
  buildWebSite,
  makeIds,
  type WebPageType
} from '@jdevalk/seo-graph-core';
import { SHELKOVO_SITE_ALTERNATE_NAMES, SHELKOVO_SITE_NAME } from '@shelkovo/seo';

import { normalizeCoordinate } from '@/lib/geometry/coordinate-precision';
import { absoluteUrl } from '@/lib/site';
import { siteNavigation, siteNavigationLabel } from '@/lib/site-navigation';

import type { BreadcrumbItem } from './breadcrumbs';
import type {
  CollectionPageInput,
  ListEntry,
  PageEntity,
  PageInput,
  PlacePageInput
} from './json-ld-types';

export const schemaLanguage = 'ru-RU';
const siteUrl = absoluteUrl('/');
export const ids = makeIds({ siteUrl });
export const publisherRef = { '@id': ids.organization('publisher') };

const siteSchema = () => {
  const publisher = {
    '@type': 'Organization',
    '@id': publisherRef['@id'],
    name: SHELKOVO_SITE_NAME,
    url: siteUrl
  };
  const website = buildWebSite(
    {
      name: SHELKOVO_SITE_NAME,
      alternateName: SHELKOVO_SITE_ALTERNATE_NAMES,
      url: siteUrl,
      inLanguage: schemaLanguage,
      publisher: publisherRef
    },
    ids
  );
  return { website, publisher };
};

export const homeSchema = (input: {
  readonly description: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
}): readonly GraphEntity[] => {
  const { website, publisher } = siteSchema();
  const imageId = ids.primaryImage(siteUrl);
  const image = buildImageObject(
    {
      id: imageId,
      url: absoluteUrl(input.image),
      width: input.imageWidth,
      height: input.imageHeight,
      caption: input.imageAlt
    },
    ids
  );
  const page = buildWebPage(
    {
      name: SHELKOVO_SITE_NAME,
      url: siteUrl,
      description: input.description,
      inLanguage: schemaLanguage,
      isPartOf: { '@id': ids.website },
      primaryImage: { '@id': imageId }
    },
    ids
  );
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
  return [
    website,
    { ...publisher, alternateName: SHELKOVO_SITE_ALTERNATE_NAMES },
    navigation,
    page,
    image
  ];
};

const breadcrumbListSchema = (links: readonly BreadcrumbItem[], url: string) => {
  const items = links.flatMap(({ label, href }, index) => {
    const target = index === links.length - 1 ? url : href;
    return target ? [{ name: label, url: absoluteUrl(target) }] : [];
  });
  return buildBreadcrumbList({ url, items }, ids);
};

const itemListSchema = (url: string, items: readonly ListEntry[]) => ({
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
  fields: Readonly<Record<string, unknown>> = {},
  entity?: PageEntity | readonly PageEntity[]
): readonly GraphEntity[] => {
  const url = absoluteUrl(input.url);
  const breadcrumb = input.breadcrumbs?.length
    ? breadcrumbListSchema(input.breadcrumbs, url)
    : undefined;
  const entities: readonly PageEntity[] = !entity ? [] : Array.isArray(entity) ? entity : [entity];
  const references = entities.map((item) => ({ '@id': item['@id'] }));
  const page = buildWebPage(
    {
      name: input.name,
      description: input.description,
      url,
      inLanguage: schemaLanguage,
      isPartOf: { '@id': ids.website },
      breadcrumb: breadcrumb?.['@id'] ? { '@id': breadcrumb['@id'] } : undefined,
      mainEntity: Array.isArray(entity) && references.length ? references : references[0]
    },
    ids,
    type
  );
  const { website, publisher } = siteSchema();
  const docs: GraphEntity[] = [{ ...page, ...fields }, ...entities];
  if (breadcrumb) {
    docs.push(breadcrumb);
  }
  return [...docs, website, publisher];
};

export const collectionPageSchema = (input: CollectionPageInput): readonly GraphEntity[] => {
  const list = input.items?.length
    ? itemListSchema(absoluteUrl(input.url), input.items)
    : undefined;
  return pageSchema('CollectionPage', input, {}, list);
};

export const placePageSchema = (input: PlacePageInput): readonly GraphEntity[] => {
  const url = absoluteUrl(input.url);
  const { coordinates } = input;
  return pageSchema(
    'WebPage',
    input,
    {},
    {
      '@type': 'Place',
      '@id': `${url}#place`,
      name: input.name,
      description: input.description,
      url,
      mainEntityOfPage: { '@id': ids.webPage(url) },
      address: input.address,
      keywords: input.keywords,
      sameAs: input.sameAs,
      geo: coordinates
        ? {
            '@type': 'GeoCoordinates',
            latitude: normalizeCoordinate(coordinates.lat),
            longitude: normalizeCoordinate(coordinates.lng)
          }
        : undefined
    }
  );
};
