import { SHELKOVO_SITE_ALTERNATE_NAMES, SHELKOVO_SITE_NAME } from '@shelkovo/seo';
import { beforeAll, describe, expect, expectTypeOf, it } from 'vitest';

import type { ListEntry } from '@/lib/json-ld-types';

let collectionPageSchema: typeof import('../json-ld').collectionPageSchema;
let homeSchema: typeof import('../json-ld').homeSchema;

beforeAll(async () => {
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ collectionPageSchema, homeSchema } = await import('../json-ld'));
});

describe('shared JSON-LD schemas', () => {
  it('links the website, publisher and navigation in one homepage graph', () => {
    const names = { name: SHELKOVO_SITE_NAME, alternateName: SHELKOVO_SITE_ALTERNATE_NAMES };
    const publisher = { '@id': 'https://example.com/#/schema.org/Organization/publisher' };
    expect(homeSchema()).toMatchObject([
      { '@type': 'WebSite', ...names, publisher },
      { '@type': 'Organization', ...names, ...publisher },
      {
        '@type': 'SiteNavigationElement',
        isPartOf: { '@id': 'https://example.com/#/schema.org/WebSite' }
      }
    ]);
  });

  it('builds the ordered collection graph with absolute URLs', () => {
    const schema = collectionPageSchema({
      name: 'Раздел',
      description: 'Описание раздела.',
      url: '/section/',
      items: [{ name: 'Первый', url: '/section/first/' }, { name: 'Второй' }],
      breadcrumbs: [
        { name: 'Главная', url: '/' },
        { name: 'Раздел', url: '/section/' }
      ]
    });

    const url = 'https://example.com/section/';
    const site = { '@id': 'https://example.com/#/schema.org/WebSite' };
    const publisher = { '@id': 'https://example.com/#/schema.org/Organization/publisher' };
    expect(schema).toMatchObject([
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        isPartOf: site,
        mainEntity: { '@id': `${url}#items` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        potentialAction: [{ '@type': 'ReadAction', target: [url] }],
        inLanguage: 'ru-RU'
      },
      {
        '@type': 'ItemList',
        '@id': `${url}#items`,
        numberOfItems: 2,
        itemListElement: [
          { position: 1, item: `${url}first/` },
          { position: 2, name: 'Второй' }
        ]
      },
      { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb` },
      { '@type': 'WebSite', ...site, publisher },
      { '@type': 'Organization', ...publisher }
    ]);
  });

  it('embeds an entity in the list when it has no page of its own', () => {
    const offer = { '@type': 'Offer', price: 250_000, priceCurrency: 'RUB' };
    const [, list] = collectionPageSchema({
      name: 'Предложения',
      description: 'Цены предложений.',
      url: '/section/',
      items: [{ entity: offer }]
    });

    expect(list?.itemListElement).toEqual([{ '@type': 'ListItem', position: 1, item: offer }]);
  });

  it('keeps list item URLs optional and omits an empty list', () => {
    expectTypeOf<{ readonly name: string }>().toMatchTypeOf<ListEntry>();

    expect(
      collectionPageSchema({
        name: 'Пустой раздел',
        description: 'Пока без элементов.',
        url: '/empty/',
        items: [],
        breadcrumbs: []
      }).map((node) => node['@type'])
    ).toMatchInlineSnapshot(`
      [
        "CollectionPage",
        "WebSite",
        "Organization",
      ]
    `);
  });
});
