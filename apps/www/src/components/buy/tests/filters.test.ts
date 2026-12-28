import { expect, it } from 'vitest';

import {
  defaultFilters,
  partCounts,
  readFilters,
  selectRows,
  sortMetric,
  writeFilters
} from '@/components/buy/catalog/filters';
import type { BuySummary } from '@/components/buy/data/types';

const row = (n: number, price = 5_000_000): BuySummary => ({
  parcel: {
    code: `SHR-A${n}`,
    part: 'shr',
    aliases: [],
    features: ['trees'],
    cadastralNumbers: [`50:33:0010101:${n}`],
    areaM2: 1000
  },
  offer: { source: 'developer', status: 'available', price },
  unitPrice: price / 10,
  scheme: { rings: [], neighborCount: 2, soldCount: 0, sharedBoundaryM: 50 },
  comparison: undefined,
  checkpoints: { open: undefined, closed: undefined }
});

const read = (query: string) => readFilters(new URLSearchParams(query));
const codes = (rows: readonly BuySummary[], query = '') =>
  selectRows(rows, read(query)).rows.map(({ parcel }) => parcel.code);

it('round-trips the public selection and omits defaults, private state and invalid options', () => {
  const filters = read(
    'p=SHR-A2&q=A2&parts=shr,shf&features=trees,pond&areaFrom=0&areaTo=12&priceFrom=3500000&priceTo=5000000&unitTo=400&type=plot&resale=1&deal=1&asphalt=1&paved=1&sort=-median'
  );
  expect(readFilters(writeFilters(filters))).toEqual(filters);
  expect(writeFilters(defaultFilters()).toString()).toBe('');
  expect(
    writeFilters(
      read(
        'favorites=1&parts=shp,shp,no&sort=constructor&areaTo=-1&unitTo=1e3&status=sold&features=bogus'
      )
    ).toString()
  ).toBe('parts=shp');
});

it('keeps partial frontage and an alternative paved route independent', () => {
  const access = { perimeterM: 120, roadM: 20, asphaltM: 0.2, fullyPaved: false, walks: [] };
  const rows = [
    row(1),
    { ...row(2), access },
    { ...row(3), access: { ...access, asphaltM: 0, fullyPaved: true } },
    { ...row(4), access: { ...access, fullyPaved: true } }
  ];
  expect(codes(rows, 'asphalt=1')).toEqual(['SHR-A2', 'SHR-A4']);
  expect(codes(rows, 'paved=1')).toEqual(['SHR-A3', 'SHR-A4']);
  expect(codes(rows, 'asphalt=1&paved=1')).toEqual(['SHR-A4']);
});

it('sorts by the open checkpoint route and keeps missing routes last', () => {
  const gate = { slug: 'river-checkpoint', name: 'КПП', meters: 130 };
  const rows = [
    { ...row(1), checkpoints: { closed: gate } },
    { ...row(2), checkpoints: { open: { ...gate, meters: 250 }, closed: gate } },
    { ...row(3), checkpoints: { open: { ...gate, meters: 180 } } }
  ];
  expect(codes(rows, 'sort=checkpoint')).toEqual(['SHR-A3', 'SHR-A2', 'SHR-A1']);
  expect(codes(rows, 'sort=-checkpoint')).toEqual(['SHR-A2', 'SHR-A3', 'SHR-A1']);
});

it('restricts a map link to the full code even when only partial matches remain', () => {
  const other = row(2);
  const similar: BuySummary[] = [
    row(20),
    { ...other, parcel: { ...other.parcel, code: 'SHV-A2', part: 'shv' } }
  ];
  expect(codes([row(2), ...similar], 'p=SHR-A2&q=A2')).toEqual(['SHR-A2']);
  expect(codes(similar, 'p=SHR-A2')).toEqual([]);
  const aliased = { ...other, parcel: { ...other.parcel, aliases: ['SHR-B2'] } };
  expect(codes([aliased, ...similar], 'p=shr-b2')).toEqual(['SHR-A2']);
});

it.each(['а2', 'shr-a2', '50:33:0010101:2', 'B2', 'SHR-B2'])(
  'ranks exact matches before cheaper partial matches for %s',
  (q) => {
    const rows = [2, 20, 21].map((n) => {
      const item = row(n, 100 - n);
      return { ...item, parcel: { ...item.parcel, aliases: [`SHR-B${n}`] } };
    });
    expect(codes(rows, `q=${q}`)).toEqual(['SHR-A2', 'SHR-A21', 'SHR-A20']);
  }
);

it('includes both bounds, counts a multi-feature match once and ignores only part for counters', () => {
  const item = row(2, 4_000_000);
  const rows: BuySummary[] = [
    row(1, 3_500_000),
    { ...item, parcel: { ...item.parcel, features: ['trees', 'pond'] } },
    row(3, 3_499_999),
    row(4, 4_000_001),
    { ...row(5, 4_000_000), unitPrice: undefined },
    { ...item, parcel: { ...item.parcel, code: 'SHP-A2', part: 'shp', features: ['pond'] } }
  ];
  const query =
    'parts=shr&features=pond,trees&areaFrom=10&areaTo=10&priceFrom=3500000&priceTo=4000000&unitTo=400';
  expect(codes(rows, query)).toEqual(['SHR-A1', 'SHR-A2']);
  expect(partCounts(rows, read(query))).toMatchObject({ shr: 2, shp: 1, all: 3 });
  expect(codes(rows, 'features=pond&unitTo=399,99')).toEqual([]);
});

it('keeps the budget and sort but ignores retired filters in shared links', () => {
  const query = 'movement=up&status=reserved&source=private&priceTo=5000000&sort=-price';
  expect(codes([row(1, 3_000_000), row(2, 4_000_000), row(3, 6_000_000)], query)).toEqual([
    'SHR-A2',
    'SHR-A1'
  ]);
  expect(writeFilters(read(query)).toString()).toBe('priceTo=5000000&sort=-price');
});

it('filters private listings by house and price without borrowing the developer resale mark', () => {
  const rows: BuySummary[] = [
    {
      ...row(1),
      unitPrice: undefined,
      offer: {
        source: 'private',
        price: 4_000_000,
        publishedOn: '2026-01-02',
        url: 'https://example.org',
        house: {}
      }
    },
    {
      ...row(2),
      offer: { source: 'developer', price: 5_000_000, status: 'reserved', secondarySale: true }
    }
  ];
  expect(codes(rows, 'type=house&priceTo=4000000')).toEqual(['SHR-A1']);
  expect(codes(rows, 'resale=1')).toEqual(['SHR-A2']);
});

it.each([
  ['priceFrom=5&priceTo=3', /цен/],
  ['areaFrom=12&areaTo=8', /площад/],
  ['priceFrom=1&priceTo=0', /цен/]
] as const)('rejects reversed bounds: %s', (query, field) => {
  const filters = read(query);
  expect(selectRows([row(1, 5_000_000)], filters)).toEqual({
    rows: [],
    error: expect.stringMatching(field)
  });
});

it.each(['priceFrom', 'priceTo', 'areaFrom', 'areaTo', 'unitTo'] as const)(
  'blocks results and counters until invalid input in %s is corrected',
  (key) => {
    const filters = defaultFilters();
    const rows = [row(1, 4_000_000)];
    filters[key] = 'abc';
    expect(selectRows(rows, filters)).toEqual({ rows: [], error: expect.any(String) });
    expect(partCounts(rows, filters).all).toBe(0);
    expect(writeFilters(filters).has(key)).toBe(false);
    filters[key] = '';
    expect(selectRows(rows, filters).rows).toEqual(rows);
  }
);

it('reports invalid fields before reversed ranges and keeps valid bounds in links', () => {
  const filters = read('priceFrom=2&priceTo=0&areaFrom=10,5&areaTo=10');
  filters.unitTo = '1e3';
  filters.priceFrom = '2,0';
  expect(selectRows([], filters).error).toMatch(/целых рублях/);
  filters.priceFrom = '2';
  expect(selectRows([], filters).error).toMatch(/цену сотки/);
  expect(writeFilters(filters).toString()).toBe('priceFrom=2&priceTo=0&areaFrom=10%2C5&areaTo=10');
  filters.unitTo = ' ';
  expect(selectRows([], filters).error).toMatch(/Минимальная цена/);
  expect(partCounts([row(1, 2)], filters).all).toBe(0);
});

it('includes both ruble limits and excludes offers one ruble above the budget', () => {
  const filters = defaultFilters();
  filters.priceFrom = '7 000 000';
  filters.priceTo = '7 000 001';
  const rows = [row(1, 6_999_999), row(2, 7_000_000), row(3, 7_000_001)];
  expect(selectRows(rows, filters).rows).toEqual(rows.slice(1));
  expect(selectRows([row(4, 7_000_002)], filters)).toEqual({ rows: [] });
});

it.each(['7,5', '7.5', '9007199254740992'])('rejects invalid ruble amounts: %s', (priceTo) => {
  const filters = defaultFilters();
  filters.priceTo = priceTo;
  expect(selectRows([row(1, 7)], filters).error).toBeDefined();
  expect(writeFilters(filters).has('priceTo')).toBe(false);
});

it('uses whole rubles in links without guessing the scale', () => {
  const query = 'priceFrom=7&priceTo=7000001';
  const filters = read(query);
  expect(filters).toMatchObject({ priceFrom: '7', priceTo: '7\u00a0000\u00a0001' });
  expect(writeFilters(filters).toString()).toBe(query);
});

it('applies the same budget to number search and part counts', () => {
  const rows = [row(1, 4_100_000), row(2, 4_800_000), row(20, 4_350_000), row(21, 4_500_000)];
  const filters = read('priceTo=4200000&q=A2&sort=-price');
  expect(selectRows(rows, filters)).toEqual({ rows: [] });
  expect(partCounts(rows, filters).all).toBe(0);
  expect(partCounts(rows, read('priceTo=4200000')).all).toBe(1);
});

it('keeps unknowns last in both directions and sorts numbers naturally', () => {
  const rows = [{ ...row(1), unitPrice: undefined }, row(10, 2), row(2, 3)];
  expect(codes(rows, 'sort=unit')).toEqual(['SHR-A10', 'SHR-A2', 'SHR-A1']);
  expect(codes(rows, 'sort=-unit')).toEqual(['SHR-A2', 'SHR-A10', 'SHR-A1']);
  expect(codes(rows, 'sort=code')).toEqual(['SHR-A1', 'SHR-A2', 'SHR-A10']);
});

it('breaks neighbor ties by total shared length and exposes only the current metric', () => {
  const item = row(2);
  const rows = [row(1), { ...item, scheme: { ...item.scheme, sharedBoundaryM: 40 } }];
  expect(codes(rows, 'sort=neighbors')).toEqual(['SHR-A2', 'SHR-A1']);
  expect(sortMetric('-neighbors')).toBe('neighbors');
  expect(sortMetric('price')).toBeUndefined();
});
