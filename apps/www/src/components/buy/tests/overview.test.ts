import { expect, it } from 'vitest';

import { compactPrice, overview } from '@/components/buy/catalog/overview';
import type { BuySummary } from '@/components/buy/data/types';

const row = (input: number | BuySummary['offer'], areaM2?: number): BuySummary => {
  const offer: BuySummary['offer'] =
    typeof input === 'number' ? { source: 'developer', status: 'available', price: input } : input;
  return {
    parcel: {
      code: 'SHR-A1',
      part: 'shr',
      aliases: [],
      features: [],
      cadastralNumbers: [],
      areaM2
    },
    offer,
    unitPrice: areaM2 && !offer.house ? (offer.price * 100) / areaM2 : undefined,
    scheme: { rings: [], neighborCount: 0, soldCount: 0, sharedBoundaryM: 0 },
    checkpoints: {}
  };
};

const reserved = row({ source: 'developer', status: 'reserved', price: 500_000 }, 500);
const house = row(
  {
    source: 'private',
    price: 20_000_000,
    house: {},
    publishedOn: '2026-01-01',
    url: 'https://example.org/ad'
  },
  2500
);

const text = (value: string) => value.replaceAll('\u00a0', ' ');

it('counts every offer but prices only free land, including private listings without area', () => {
  const listing = row({
    source: 'private',
    price: 3_200_000,
    publishedOn: '2026-01-01',
    url: 'https://example.org/ad'
  });
  const result = overview([reserved, row(18_700_000, 1700), house, listing, row(4_000_000, 800)]);
  expect({ ...result, summary: text(result.summary) }).toMatchInlineSnapshot(`
    {
      "minimum": 3200000,
      "snippet": "3 свободных участка от 3,2 до 18,7 млн ₽",
      "startingPrice": "от 3,2 млн ₽",
      "summary": "В каталоге 5 предложений. Цены от 3 200 000 ₽ за участок и от 500 000 ₽ за сотку.",
      "total": 5,
    }
  `);
});

it('omits unit prices when no free land has a known area', () => {
  expect(text(overview([reserved, row(3_000_000), row(5_000_000)]).summary)).toMatchInlineSnapshot(
    `"В каталоге 3 предложения. Цены от 3 000 000 ₽ за участок."`
  );
});

it('shows a single known area and collapses equal prices', () => {
  const land = row(4_200_000, 1050);
  const single = overview([land]);
  const pair = overview([land, row(4_200_000)]);
  expect(text(single.summary)).toContain('Цена сотки: 400 000 ₽');
  expect(text(pair.summary)).toContain('Цена сотки (известна для 1 из 2): 400 000 ₽');
  expect([single.snippet, pair.snippet, pair.startingPrice]).toMatchInlineSnapshot(`
    [
      "1 свободный участок (10,5 сот.) за 4,2 млн ₽",
      "2 свободных участка по 4,2 млн ₽",
      "4,2 млн ₽",
    ]
  `);
});

it('rounds search ranges to tenths of a million without changing exact starting prices', () => {
  expect(text(compactPrice(3_200_001))).toBe('3 200 001 ₽');
  expect(overview([row(4_049_100), row(10_078_400)]).snippet).toMatchInlineSnapshot(
    `"2 свободных участка от 4 до 10,1 млн ₽"`
  );
  expect(text(overview([row(3_200_001), row(3_201_000)]).snippet)).toMatchInlineSnapshot(
    `"2 свободных участка около 3,2 млн ₽"`
  );
});

it('labels house prices and excludes the cheaper reserved house', () => {
  const booked = row(
    {
      source: 'developer',
      status: 'reserved',
      price: 6_000_000,
      house: {}
    },
    700
  );
  expect(overview([house, booked])).toMatchInlineSnapshot(`
    {
      "minimum": undefined,
      "snippet": "1 свободный участок с домом (25 сот.) за 20 млн ₽",
      "startingPrice": "с домом 20 млн ₽",
      "summary": "В каталоге 2 предложения. 1 свободный участок с домом (25 сот.) за 20 млн ₽.",
      "total": 2,
    }
  `);
});

it('omits prices when no offer is free', () => {
  expect(
    [[], [reserved], Array<BuySummary>(5).fill(reserved)].map((rows) => {
      const { minimum, snippet, startingPrice, summary } = overview(rows);
      return [minimum, snippet, startingPrice, summary];
    })
  ).toMatchInlineSnapshot(`
    [
      [
        undefined,
        "Сейчас нет предложений",
        "",
        "В каталоге пока нет предложений.",
      ],
      [
        undefined,
        "1 участок забронирован",
        "Всё забронировано",
        "1 участок забронирован.",
      ],
      [
        undefined,
        "Все 5 участков забронированы",
        "Всё забронировано",
        "Все 5 участков забронированы.",
      ],
    ]
  `);
});
