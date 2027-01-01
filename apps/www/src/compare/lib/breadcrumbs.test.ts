import { describe, expect, it } from 'vitest';

import type { BreadcrumbItem } from '@/lib/breadcrumbs';
import { pageSchema } from '@/lib/json-ld';
import { tariffSchemaBreadcrumbs } from '@/lib/tariff-tldr/breadcrumbs';

import { compareBreadcrumbs, comparePageBreadcrumbs, settlementBreadcrumbs } from './breadcrumbs';

const FIXTURE_LABEL = 'Fixture';

const assertPageContract = (breadcrumbs: readonly Required<BreadcrumbItem>[]) => {
  const schema = pageSchema('WebPage', {
    name: FIXTURE_LABEL,
    description: FIXTURE_LABEL,
    url: breadcrumbs.at(-1)!.href,
    breadcrumbs: tariffSchemaBreadcrumbs(breadcrumbs)
  }).find((node) => node['@type'] === 'BreadcrumbList');
  expect(schema).not.toHaveProperty('@context');
  expect(schema).toMatchObject({
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((breadcrumb, index) => {
      const url = new URL(breadcrumb.href, import.meta.env.SITE).toString();
      return {
        name: breadcrumb.label,
        item: index === breadcrumbs.length - 1 ? { '@id': url } : url,
        position: index + 1
      };
    })
  });
};

describe('compare breadcrumbs', () => {
  it('keeps the canonical compare route', () => {
    expect(compareBreadcrumbs()).toMatchInlineSnapshot(`
      [
        {
          "href": "/",
          "label": "Главная",
        },
        {
          "href": "/815/tldr/",
          "label": "Тариф 815",
        },
        {
          "href": "/815/compare/",
          "label": "Сравнение тарифов",
        },
      ]
    `);
  });

  it('preserves nested compare routes below the tariff and compare parents', () => {
    expect(
      [
        comparePageBreadcrumbs(FIXTURE_LABEL, '/fixture-rating/'),
        settlementBreadcrumbs(FIXTURE_LABEL, 'fixture-settlement')
      ].map((items) => items.map((item) => `${item.label}: ${item.href}`))
    ).toMatchInlineSnapshot(`
      [
        [
          "Главная: /",
          "Тариф 815: /815/tldr/",
          "Сравнение тарифов: /815/compare/",
          "Fixture: /815/compare/fixture-rating/",
        ],
        [
          "Главная: /",
          "Тариф 815: /815/tldr/",
          "Сравнение тарифов: /815/compare/",
          "Fixture: /815/compare/settlements/fixture-settlement/",
        ],
      ]
    `);
  });

  it.each([
    ['index', () => compareBreadcrumbs()],
    ['rating', () => comparePageBreadcrumbs(FIXTURE_LABEL, '/fixture-rating/')],
    ['settlement', () => settlementBreadcrumbs(FIXTURE_LABEL, 'fixture-settlement')]
  ])('keeps visible and structured breadcrumbs aligned on the %s route', (_, breadcrumbs) => {
    assertPageContract(breadcrumbs());
  });
});
