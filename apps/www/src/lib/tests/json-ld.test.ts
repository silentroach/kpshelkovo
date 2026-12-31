import { serializeSchema, SHELKOVO_SITE_ALTERNATE_NAMES, SHELKOVO_SITE_NAME } from '@shelkovo/seo';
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
    expect(homeSchema()).toMatchObject({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', ...names, publisher },
        { '@type': 'Organization', ...names, ...publisher },
        {
          '@type': 'SiteNavigationElement',
          isPartOf: { '@id': 'https://example.com/#/schema.org/WebSite' }
        }
      ]
    });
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

    expect(serializeSchema(schema)).toMatchInlineSnapshot(`
      [
        "{"@context":"https://schema.org","@type":"CollectionPage","@id":"https://example.com/section/","url":"https://example.com/section/","name":"Раздел","isPartOf":{"@id":"https://example.com/#/schema.org/WebSite"},"potentialAction":[{"@type":"ReadAction","target":["https://example.com/section/"]}],"breadcrumb":{"@id":"https://example.com/section/#breadcrumb"},"description":"Описание раздела.","inLanguage":"ru-RU","mainEntity":{"@id":"https://example.com/section/#items"}}",
        "{"@context":"https://schema.org","@type":"ItemList","@id":"https://example.com/section/#items","url":"https://example.com/section/","numberOfItems":2,"itemListElement":[{"@type":"ListItem","position":1,"name":"Первый","item":"https://example.com/section/first/"},{"@type":"ListItem","position":2,"name":"Второй"}]}",
        "{"@context":"https://schema.org","@type":"BreadcrumbList","@id":"https://example.com/section/#breadcrumb","itemListElement":[{"@type":"ListItem","position":1,"name":"Главная","item":"https://example.com/"},{"@type":"ListItem","position":2,"name":"Раздел","item":{"@id":"https://example.com/section/"}}]}",
      ]
    `);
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
      serializeSchema(
        collectionPageSchema({
          name: 'Пустой раздел',
          description: 'Пока без элементов.',
          url: '/empty/',
          items: [],
          breadcrumbs: []
        })
      )
    ).toMatchInlineSnapshot(`
      [
        "{"@context":"https://schema.org","@type":"CollectionPage","@id":"https://example.com/empty/","url":"https://example.com/empty/","name":"Пустой раздел","isPartOf":{"@id":"https://example.com/#/schema.org/WebSite"},"potentialAction":[{"@type":"ReadAction","target":["https://example.com/empty/"]}],"description":"Пока без элементов.","inLanguage":"ru-RU"}",
      ]
    `);
  });
});
