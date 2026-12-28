import { expect, it } from 'vitest';

import { buildParcelsDataset } from '../load';
import { buildParcelCatalog } from '../offer-catalog';
import { RawParcelSchema } from '../raw-schema';

const entry = (
  n: number,
  status: 'available' | 'reserved' | 'sold',
  price?: number,
  south = 55
) => {
  const x = 37 + n / 1000;
  const right = 37 + (n + 1) / 1000;
  return {
    id: `shr/a/a${n}`,
    body: '',
    data: RawParcelSchema.parse({
      code: `SHR-A${n}`,
      cadastral_number: `50:33:0010101:${n}`,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, south],
            [right, south],
            [right, south + 0.001],
            [x, south + 0.001],
            [x, south]
          ]
        ]
      },
      status,
      price_history: price ? [{ on: '2026-09-22', price }] : []
    })
  };
};

it.each(['available', 'reserved'] as const)(
  'rejects an unpriced %s offer with its primary code',
  (status) => {
    const dataset = buildParcelsDataset([entry(1, status)]);
    expect(() => buildParcelCatalog(dataset, [])).toThrow(/price.*SHR-A1/);
  }
);

it('uses the private price even when the reserved plot has no developer price', () => {
  const dataset = buildParcelsDataset(
    [entry(1, 'reserved')],
    `
    - parcel: SHR-A1
      cadastral_numbers: ['50:33:0010101:1']
      price: 3000000
      published_on: '2026-09-22'
      url: https://example.org/ad
  `
  );
  const [row] = buildParcelCatalog(dataset, []).offers;
  expect(row?.offer).toMatchObject({ source: 'private', price: 3_000_000 });
});

it('shares scheme and routes with offers but keeps all cards free of prices and history', () => {
  const entries = [entry(1, 'available', 4_000_000), entry(2, 'sold', 3_000_000)];
  const { cards, offers } = buildParcelCatalog(buildParcelsDataset(entries), []);
  expect(cards.map(({ parcel }) => parcel.code)).toEqual(['SHR-A1', 'SHR-A2']);
  expect(JSON.stringify(cards)).not.toMatch(/price|history|offer|comparison|similarCodes/i);
  for (const key of ['scheme', 'access', 'checkpoints'] as const) {
    expect(cards[0]![key]).toBe(offers[0]![key]);
  }
  expect(cards[1]?.scheme.neighbors).toMatchObject([{ code: 'SHR-A1', available: true }]);
});

it('keeps the outline and status of a sold neighbor outside the selection', () => {
  const entries = [entry(1, 'available', 4_000_000), entry(2, 'sold')];
  const catalog = buildParcelCatalog(buildParcelsDataset(entries), []).offers;
  expect(catalog).toHaveLength(1);
  expect(catalog[0]?.offer).toMatchObject({ price: 4_000_000, lastChange: undefined });
  expect(catalog[0]?.scheme).toMatchObject({
    soldCount: 1,
    neighbors: [{ code: 'SHR-A2', status: 'sold', available: false, rings: [expect.any(Array)] }],
    sharedBoundaryM: expect.closeTo(111.195, 3),
    sides: [
      { lengthM: expect.closeTo(63.78, 1) },
      { lengthM: expect.closeTo(111.195, 3) },
      { lengthM: expect.closeTo(63.78, 1) },
      { lengthM: expect.closeTo(111.195, 3) }
    ]
  });
});

it('shows a corner contact only in surroundings and omits distant plots', () => {
  const entries = [
    entry(1, 'available', 4_000_000),
    entry(2, 'sold', undefined, 55.001),
    entry(90, 'sold')
  ];
  const [row] = buildParcelCatalog(buildParcelsDataset(entries), []).offers;
  expect(row?.scheme).toMatchObject({
    surroundings: [{ code: 'SHR-A2', status: 'sold', rings: [expect.any(Array)] }],
    neighbors: [],
    soldCount: 0,
    sharedBoundaryM: 0
  });
});

it('omits distances outside the road network', () => {
  const [row] = buildParcelCatalog(buildParcelsDataset([entry(1, 'available', 100)]), []).offers;
  expect(row?.checkpoints).toEqual({ open: undefined, closed: undefined });
});
