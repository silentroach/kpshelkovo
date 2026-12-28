import { expect, it } from 'vitest';

import { buildParcelsDataset } from '../load';
import { buildParcelOfferCatalog, nearestCheckpoints } from '../offer-catalog';
import type { CheckpointPlace } from '../offer-types';
import { RawParcelSchema } from '../raw-schema';

const entry = (n: number, status: 'available' | 'reserved' | 'sold', price?: number) => {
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
            [x, 55],
            [right, 55],
            [right, 55.001],
            [x, 55.001],
            [x, 55]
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
    expect(() => buildParcelOfferCatalog(dataset, [])).toThrow(/price.*SHR-A1/);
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
  const [row] = buildParcelOfferCatalog(dataset, []);
  expect(row?.offer).toMatchObject({ source: 'private', price: 3_000_000 });
});

it('keeps the outline and status of a sold neighbor outside the selection', () => {
  const entries = [entry(1, 'available', 4_000_000), entry(2, 'sold')];
  const catalog = buildParcelOfferCatalog(buildParcelsDataset(entries), []);
  expect(catalog).toHaveLength(1);
  expect(catalog[0]?.offer).toMatchObject({ price: 4_000_000, lastChange: undefined });
  expect(catalog[0]?.scheme).toMatchObject({
    soldCount: 1,
    neighbors: [{ code: 'SHR-A2', status: 'sold', rings: [expect.any(Array)] }],
    sharedBoundaryM: expect.closeTo(111.195, 3),
    sides: [
      { lengthM: expect.closeTo(63.78, 1) },
      { lengthM: expect.closeTo(111.195, 3) },
      { lengthM: expect.closeTo(63.78, 1) },
      { lengthM: expect.closeTo(111.195, 3) }
    ]
  });
});

it('measures from the label to the nearest open local checkpoint and keeps a closer closure', () => {
  const place = (slug: string, lat: number): CheckpointPlace => ({
    slug,
    name: slug,
    coordinates: { lng: 37, lat },
    status: 'existing'
  });
  const places: readonly CheckpointPlace[] = [
    place('greenwood-2-kpp', 55),
    { ...place('park-checkpoint', 55), status: 'planned' },
    { ...place('village-checkpoint', 55.001), availability: 'closed' },
    place('river-checkpoint', 55.005),
    place('forest-checkpoint', 55.01)
  ];
  const nearest = nearestCheckpoints([37, 55], places);
  expect(nearest).toMatchObject({
    open: { slug: 'river-checkpoint', meters: expect.closeTo(556, 0) },
    closed: { slug: 'village-checkpoint', meters: expect.closeTo(111, 0) }
  });
  expect(nearestCheckpoints([37, 55.01], places)).toMatchObject({
    open: { slug: 'forest-checkpoint', meters: 0 },
    closed: undefined
  });
});
