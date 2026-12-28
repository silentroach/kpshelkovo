import { expect, it } from 'vitest';
import { z } from 'zod';

import { areaCatalogs } from '@/lib/parcels/public-surface';

import { buyListEntries, catalogPage } from '../seo';
import type { BuySummary } from '../types';

const offerSchema = z.strictObject({
  '@type': z.literal('Offer'),
  identifier: z.string(),
  name: z.string(),
  description: z.string().optional(),
  price: z.int().positive(),
  priceCurrency: z.literal('RUB'),
  availability: z.literal('https://schema.org/Reserved').optional()
});

const row = (parcel: BuySummary['parcel'], offer: BuySummary['offer']): BuySummary => ({
  parcel,
  offer,
  scheme: { rings: [], neighborCount: 0, sharedBoundaryM: 0, soldCount: 0 },
  checkpoints: {}
});

const plot = {
  code: 'SHV-A1',
  part: 'shv',
  features: [],
  aliases: [],
  cadastralNumbers: []
} as const;

const offers = (rows: readonly BuySummary[]) =>
  buyListEntries(rows).map(({ entity }) =>
    offerSchema.parse(JSON.parse(JSON.stringify(entity).replaceAll('\u00a0', '·')))
  );

it('keeps only local offers in the list and excludes reserved prices from metadata', () => {
  const village = areaCatalogs.find(({ part }) => part === 'shv');
  const reserved = row(plot, { source: 'developer', status: 'reserved', price: 3_000_000 });
  const other = row(
    { ...plot, part: 'shp', code: 'SHP-A1' },
    {
      source: 'developer',
      status: 'available',
      price: 2_000_000
    }
  );
  const page = catalogPage([other, reserved], village);
  const list = z
    .object({
      itemListElement: z.array(z.object({ item: z.object({ identifier: z.string() }) }))
    })
    .parse(page.schema.find((doc) => doc['@type'] === 'ItemList'));
  expect(list.itemListElement.map(({ item }) => item.identifier)).toEqual(['SHV-A1']);
  expect([page.title, page.description, page.snippet].join(' ')).not.toMatch(/₽|млн/);
  expect(catalogPage([other], village).schema.some((doc) => doc['@type'] === 'ItemList')).toBe(
    false
  );
});

it('orders matching numbers by full price and marks only the reserved offer', () => {
  const house = row(
    { ...plot, areaM2: 1000 },
    {
      source: 'developer',
      status: 'available',
      price: 9_000_000,
      house: { areaM2: 120 },
      secondarySale: true
    }
  );
  const reserved = row(
    { ...plot, code: 'SHP-A1', part: 'shp', areaM2: 950, features: ['forest_view'] },
    { source: 'developer', status: 'reserved', price: 3_800_000 }
  );

  expect(offers([house, { ...reserved, unitPrice: 400_000 }])).toMatchInlineSnapshot(`
    [
      {
        "@type": "Offer",
        "availability": "https://schema.org/Reserved",
        "description": "9,5·сот. · С видом на лес",
        "identifier": "SHP-A1",
        "name": "Участок A1, Шелково Парк",
        "price": 3800000,
        "priceCurrency": "RUB",
      },
      {
        "@type": "Offer",
        "description": "10·сот. · Дом 120·м² · Вторичная продажа",
        "identifier": "SHV-A1",
        "name": "Участок A1 с домом, Шелково Вилладж",
        "price": 9000000,
        "priceCurrency": "RUB",
      },
    ]
  `);
});

it('keeps a private offer without publishing its source URL or asserting availability', () => {
  const listing = row(plot, {
    source: 'private',
    url: 'https://example.org/ad',
    publishedOn: '2026-01-05',
    price: 5_000_000,
    house: {}
  });

  expect(offers([listing])).toMatchInlineSnapshot(`
    [
      {
        "@type": "Offer",
        "description": "Частное объявление",
        "identifier": "SHV-A1",
        "name": "Участок A1 с домом, Шелково Вилладж",
        "price": 5000000,
        "priceCurrency": "RUB",
      },
    ]
  `);
});

it('publishes the full price without an area or prior price changes', () => {
  const land = row(plot, { source: 'developer', status: 'available', price: 4_000_000 });

  expect(offers([land])).toMatchInlineSnapshot(`
    [
      {
        "@type": "Offer",
        "identifier": "SHV-A1",
        "name": "Участок A1, Шелково Вилладж",
        "price": 4000000,
        "priceCurrency": "RUB",
      },
    ]
  `);
});
