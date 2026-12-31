import sharp from 'sharp';
import { expect, it } from 'vitest';
import { z } from 'zod';

import type { BuySummary } from '@/components/buy/data/types';
import { buyListEntries, catalogPage } from '@/components/buy/seo/catalog-seo';
import { offerPage } from '@/components/buy/seo/offer-seo';
import { offerPreview } from '@/components/buy/seo/offer-seo-image';
import { parcelDescription } from '@/components/buy/seo/parcel-description';
import { areaCatalogs } from '@/lib/parcels/public-surface';

const offerSchema = z.strictObject({
  '@type': z.literal('Offer'),
  url: z.url(),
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

const places = new Map([
  ['river-checkpoint', { name: 'КПП' }],
  ['gate', { name: 'Шлагбаум' }],
  ['titanic', { name: 'Детская площадка «Титаник»' }],
  ['hunting-ponds', { name: 'Охотничьи пруды' }],
  ['beach', { name: 'Пляж' }],
  ['rink', { name: '«Север»' }]
]);

const access = {
  perimeterM: 140,
  roadM: 20,
  asphaltM: 10,
  fullyPaved: false
};

it('describes the nearest walks, skipping checkpoints and distinguishing mixed surfaces', () => {
  const description = parcelDescription(
    {
      parcel: plot,
      access: {
        ...access,
        walks: [
          { slug: 'river-checkpoint', category: 'checkpoint', name: 'КПП', meters: 30 },
          { slug: 'gate', category: 'closed-checkpoint', name: 'Шлагбаум', meters: 50 },
          { slug: 'titanic', category: 'playground', name: 'Титаник', meters: 339 },
          { slug: 'hunting-ponds', category: 'trail', name: 'Охотничьи пруды', meters: 691 },
          { slug: 'beach', category: 'beach', name: 'Вход на пляж', meters: 800 }
        ]
      }
    },
    places
  );
  expect(description.replaceAll('\u00a0', '·')).toMatchInlineSnapshot(
    `"Участок A1 в Шелково Вилладж: вдоль участка асфальт и щебень. В пешей доступности: детская площадка «Титаник» — 5·минут, Охотничьи пруды — 9·минут."`
  );
});

it('includes new places at 20 walking minutes and omits longer walks', () => {
  const description = (meters: number) =>
    parcelDescription(
      {
        parcel: plot,
        access: {
          ...access,
          walks: [{ slug: 'rink', category: 'sport', name: 'Каток', meters }]
        }
      },
      places
    );
  expect(description(1500)).toContain('В пешей доступности: «Север» — 20\u00a0минут.');
  expect(description(1575)).not.toContain('В пешей доступности');
});

it('keeps the house and reservation in WebPage and sale metadata only', () => {
  const active = row(
    { ...plot, areaM2: 1000, features: ['meadow'] },
    { source: 'developer', status: 'reserved', price: 5_000_000, house: { areaM2: 120 } }
  );
  const { description, schema } = offerPage(active, places).meta;
  expect(schema[0]).toMatchObject({ description });
  expect(
    [description, parcelDescription(active, places)].map((text) => text.replaceAll('\u00a0', '·'))
  ).toMatchInlineSnapshot(`
    [
      "Луговой участок A1 в Шелково Вилладж забронирован: 10·соток, дом 120·м².",
      "Луговой участок A1 в Шелково Вилладж: 10·соток.",
    ]
  `);
});

it('omits missing facts and keeps complete routes within the description budget', () => {
  expect(parcelDescription({ parcel: plot }, places)).toBe('Участок A1 в Шелково Вилладж.');
  const description = parcelDescription(
    {
      parcel: { ...plot, areaM2: 1250, features: ['forest_border'] },
      access: {
        ...access,
        walks: [
          { slug: 'beach', category: 'beach', name: 'Вход на пляж', meters: 45 },
          { slug: 'titanic', category: 'playground', name: 'Титаник', meters: 339 }
        ]
      }
    },
    places,
    { source: 'developer', status: 'reserved', price: 5_000_000, house: {} }
  );
  expect(description.length).toBeLessThanOrEqual(170);
  expect(description).toMatch(/пляж — 1\u00a0минута\.$/u);
});

it('renders the parcel contour and known area in the preview', async () => {
  const render = (width: number, areaM2?: number) =>
    offerPreview(
      { ...plot, cadastralParts: [], areaM2 },
      {
        rings: [
          [
            [0, 0],
            [width, 0],
            [width, 30],
            [0, 30],
            [0, 0]
          ]
        ],
        sides: [],
        neighbors: [],
        labelM: [15, 15],
        soldCount: 0,
        sharedBoundaryM: 0
      }
    );
  const png = await render(30);
  expect(await sharp(png).metadata()).toMatchObject({ format: 'png', width: 1200, height: 630 });
  expect([png.equals(await render(60)), png.equals(await render(30, 900))]).toEqual([false, false]);
});

const offers = (rows: readonly BuySummary[]) =>
  buyListEntries(rows).map(({ entity }) =>
    offerSchema.parse(JSON.parse(JSON.stringify(entity).replaceAll('\u00a0', '·')))
  );

it('uses the current primary code for the canonical page and preview even with an alias', () => {
  const active = row(
    { ...plot, areaM2: 945, aliases: ['SHV-A2'] },
    {
      source: 'developer',
      status: 'reserved',
      price: 3_123_456
    }
  );
  const page = offerPage(active, places).meta;
  const [entry] = buyListEntries([active]);
  expect(page.schema[0]).toMatchObject({
    mainEntity: entry!.entity,
    url: entry!.entity.url,
    image: `${entry!.entity.url}og.png`
  });
  expect([page.canonical, page.image]).toEqual(['/buy/village/a1/', '/buy/village/a1/og.png']);
});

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
        "url": "https://kpshelkovo.online/buy/park/a1/",
      },
      {
        "@type": "Offer",
        "description": "10·сот. · Дом 120·м² · Вторичная продажа",
        "identifier": "SHV-A1",
        "name": "Участок A1 с домом, Шелково Вилладж",
        "price": 9000000,
        "priceCurrency": "RUB",
        "url": "https://kpshelkovo.online/buy/village/a1/",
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
        "url": "https://kpshelkovo.online/buy/village/a1/",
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
        "url": "https://kpshelkovo.online/buy/village/a1/",
      },
    ]
  `);
});
