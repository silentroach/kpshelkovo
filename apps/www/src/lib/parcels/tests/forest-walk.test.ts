import { calculateDistance } from '@shelkovo/geo';
import { readSavedParcels } from '@shelkovo/parcels/read';
import { expect, it } from 'vitest';

import type { Segment } from '@/lib/roads/routing-types';

import { createForestWalk } from '../forest-walk';
import { buildFrontages } from '../frontage';
import { mapRawParcel } from '../mapper';
import { buildOfferGeometry } from '../offer-geometry';
import type { OfferPoint } from '../offer-geometry-types';
import type { Parcel, ParcelPosition } from '../types';

it('counts the crossing at V11, the detour at V20 and the walk through M24 to its exit', async () => {
  const records = await readSavedParcels('../../data/parcels');
  const site = buildOfferGeometry(
    records.map(({ path, data, body }) => mapRawParcel({ id: path.slice(0, -3), data, body }))
  );
  const fronts = buildFrontages(site);
  const walk = createForestWalk(fronts);
  const meters = (code: string, start: ParcelPosition, end: ParcelPosition) =>
    walk(
      site.byCode.get(code)!,
      fronts.frontage(code),
      site.project(start),
      site.project(end)
    )?.toFixed(2);
  expect({
    crossing: meters('SHF-V11', [37.70828745, 55.06250061], [37.70823416, 55.06241615]),
    detour: meters('SHF-V20', [37.71016108, 55.06365193], [37.70857611, 55.06232074]),
    viaExit: meters('SHF-M24', [37.71494315, 55.06245899], [37.70885358, 55.06216672])
  }).toMatchInlineSnapshot(`
    {
      "crossing": "10.00",
      "detour": "253.68",
      "viaExit": "773.09",
    }
  `);
}, 15000);

const degree = 1 / (calculateDistance(0, 0, 1, 0) * 1000);
// South bank at y = -12 after the place offset and the pond's 5 m outline expansion.
const point = (x: number, y: number): ParcelPosition => [
  37.74894 + ((x - 20 - 5.2) * degree) / Math.cos((55.054622 * Math.PI) / 180),
  55.054622 - (y + 12 + 3.3 + 5) * degree
];
const plot = (code: string, bottom: number, top: number): Parcel => ({
  code,
  aliases: [],
  part: 'shv',
  features: [],
  priceHistory: [],
  body: '',
  cadastralParts: [
    {
      cadastralNumber: code,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [point(0, bottom), point(0, top), point(40, top), point(40, bottom), point(0, bottom)]
        ]
      }
    }
  ]
});

const road = (left: number, right: number, y = -5): Segment => ({
  start: { id: String(left), point: point(left + 8.2, y - 0.3) },
  end: { id: String(right), point: point(right + 8.2, y - 0.3) },
  asphalt: false,
  drive: 'both',
  walk: 'both'
});

const crossing = (roads: readonly Segment[], ...others: readonly Parcel[]) => {
  const site = buildOfferGeometry([plot('A', 0, 20), ...others]);
  const fronts = buildFrontages(site, roads);
  const walk = createForestWalk(fronts);
  const geometry = site.byCode.get('A')!;
  const frontage = fronts.frontage('A');
  const metric = ([x, y]: OfferPoint) => site.project(point(x, y));
  return (start: OfferPoint, end: OfferPoint) =>
    walk(geometry, frontage, metric(start), metric(end));
};

it('counts both approaches at the same point on the axis and limits only the part outside the plot at the start', () => {
  const walk = crossing([road(0, 40)]);
  expect(walk([20, 0], [20, -9])).toBeCloseTo(9);
  expect(walk([20, 20], [20, -9])).toBeCloseTo(29);
});

it('rejects more than ten metres outside the plot at either end', () => {
  expect(crossing([road(0, 40)])([20, 0], [51, -5])).toBeUndefined();
  expect(crossing([road(15, 25, -11)])([20, 20], [20, -11])).toBeUndefined();
});

it('rejects the last few metres into the pond', () => {
  const walk = crossing([road(0, 40)]);
  expect(walk([20, 0], [20, -11])).toBeCloseTo(11);
  expect(walk([20, 0], [20, -14])).toBeUndefined();
});

it('rejects a crossing through a neighbor on either approach', () => {
  const roads = [road(0, 40)];
  expect(crossing(roads, plot('B', -3, -1))([20, 20], [20, -9])).toBeUndefined();
  expect(crossing(roads, plot('B', -8, -6))([20, 0], [20, -9])).toBeUndefined();
});

it('does not bridge a gap in the walking network by a straight line or a drive-only link', () => {
  const left = road(0, 10);
  const right = road(30, 40);
  const drive = { ...road(10, 30), walk: 'none' } as const;
  expect(crossing([left, road(10, 30), right])([5, 0], [35, -9])).toBeCloseTo(39);
  expect(crossing([left, right])([5, 0], [35, -9])).toBeUndefined();
  expect(crossing([left, drive, right])([5, 0], [35, -9])).toBeUndefined();
});
