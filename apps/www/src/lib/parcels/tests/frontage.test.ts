import { calculateDistance } from '@shelkovo/geo';
import { readSavedParcels } from '@shelkovo/parcels/read';
import { describe, expect, it } from 'vitest';

import type { Segment as Axis } from '@/lib/roads/routing-types';

import { buildFrontages } from '../frontage';
import { measureFrontage } from '../frontage-measure';
import type { Road, Segment } from '../frontage-types';
import { mapRawParcel } from '../mapper';
import { buildOfferGeometry } from '../offer-geometry';
import { offerRoads } from '../offer-roads';
import type { Parcel, ParcelGeometry, ParcelPosition } from '../types';

const degree = 1 / (calculateDistance(0, 0, 1, 0) * 1000);

it('keeps the reviewed axes outside registered parcels and water', async () => {
  const records = await readSavedParcels('../../data/parcels');
  const parcels = records.map(({ path, data, body }) =>
    mapRawParcel({ id: path.slice(0, -3), data, body })
  );
  const { network, frontage } = buildFrontages(buildOfferGeometry(parcels));
  expect(network).toHaveLength(offerRoads.length);
  expect(frontage('SHF-P40').exit).toBeUndefined();
  expect(frontage('SHF-P40').walkApproach).toBeUndefined();
  const n35 = frontage('SHF-N35');
  expect(n35.walkApproach?.extraM).toBeCloseTo(8.04, 2);
  expect([n35.exit, n35.roadM, n35.asphaltM]).toEqual([undefined, undefined, undefined]);
}, 15000);
const point = (x: number, y: number): ParcelPosition => [x * degree, y * degree];
const box = (x: number, y: number, right: number, top: number): ParcelGeometry => ({
  type: 'Polygon',
  coordinates: [[point(x, y), point(x, top), point(right, top), point(right, y), point(x, y)]]
});
const parcel = (code: string, ...parts: readonly ParcelGeometry[]): Parcel => ({
  code,
  aliases: [],
  part: 'shv',
  features: [],
  priceHistory: [],
  body: '',
  cadastralParts: parts.map((geometry, i) => ({ cadastralNumber: `${code}:${i}`, geometry }))
});
const main = parcel('A', box(0, 0, 40, 20));

describe('walking from an open side to a dead end', () => {
  // Undo the road layer registration so the fixtures use the parcel's metric frame.
  const node = (x: number, y: number) => ({ id: `${x}:${y}`, point: point(x + 8.2, y + 0.3) });
  const axis: Axis = {
    start: node(20, -30),
    end: node(20, -8),
    asphalt: true,
    drive: 'both',
    walk: 'reverse'
  };
  const approach = (roads: readonly Axis[], ...neighbors: readonly Parcel[]) =>
    buildFrontages(buildOfferGeometry([main, ...neighbors]), roads).frontage('A').walkApproach;

  it('chooses the closest reachable tip and returns the original node', () => {
    const closer = { ...axis, start: node(22, -30), end: node(22, -4) };
    const result = approach([axis, closer]);
    expect(result?.point).toEqual(closer.end.point);
    expect(result?.extraM).toBeCloseTo(Math.hypot(2, 4));
  });

  it('rejects a shared side and an intervening parcel', () => {
    expect(approach([axis], parcel('B', box(0, -2, 40, 0)))).toBeUndefined();
    expect(approach([axis], parcel('B', box(18, -5, 22, -3)))).toBeUndefined();
  });

  it('rejects a distant tip and a road directed towards the parcel only', () => {
    expect(approach([{ ...axis, end: node(20, -11) }])).toBeUndefined();
    expect(approach([{ ...axis, walk: 'forward' }])).toBeUndefined();
  });

  it('rejects a tip beyond the open side and an approach that doubles back', () => {
    const narrow = parcel('B', box(0, 0, 6, 20));
    const beyond = { ...axis, start: node(7, -30), end: node(7, -5) };
    const { frontage } = buildFrontages(buildOfferGeometry([narrow]), [beyond]);
    expect(frontage('B').walkApproach).toBeUndefined();
    expect(approach([{ ...axis, start: node(20, -3) }])).toBeUndefined();
  });

  it('does not mistake a bend for a tip even when walking on the next segment is forbidden', () => {
    const bend = { ...axis, start: axis.end, end: node(22, -8), walk: 'none' } as const;
    expect(approach([axis, bend])).toBeUndefined();
  });
});

const horizontal = (a: number, b: number, asphalt = false, y = -5): Road => ({
  start: [a, y],
  end: [b, y],
  asphalt
});

const measure = (
  roads: readonly Road[],
  parcels: readonly Parcel[] = [main],
  water: readonly Segment[] = []
) => {
  const { byCode, project, unproject } = buildOfferGeometry(parcels);
  const shapes = [...byCode.values()];
  const metric = ([x, y]: ParcelPosition) => project(point(x, y));
  const result = measureFrontage(
    shapes[0]!,
    roads.map(({ start, end, asphalt }) => ({ start: metric(start), end: metric(end), asphalt })),
    [
      ...shapes.flatMap((shape) => shape.sides),
      ...water.map(({ start, end }) => ({ start: metric(start), end: metric(end) }))
    ],
    unproject
  );
  return {
    perimeter: Math.round(result.perimeterM),
    road: result.roadM?.toFixed(2),
    asphalt: result.asphaltM?.toFixed(2),
    exit: result.exit?.map((n) => Number((n / degree).toFixed(2)))
  };
};

describe('frontage', () => {
  it('measures frontage and locates the exit on the surveyed axis even when the drawing moves', () => {
    const { byCode, project, unproject } = buildOfferGeometry([main]);
    const shape = byCode.get('A')!;
    const axis = (y: number): Road => ({
      start: project(point(-5, y)),
      end: project(point(45, y)),
      asphalt: true
    });
    const original = axis(-10);
    const drawing = axis(-12);
    const result = measureFrontage(shape, [original], shape.sides, unproject, [drawing]);
    expect(result.roads).toEqual([drawing]);
    expect(result.roadM).toBeCloseTo(40);
    expect(result.exit).toEqual(unproject(project(point(20, -10))));
  });

  it('shows the real bend and surface cut beyond the boundary without extending the measured frontage', () => {
    const { byCode, project, unproject } = buildOfferGeometry([main]);
    const shape = byCode.get('A')!;
    const axis: Road = {
      start: project(point(-60, -5)),
      end: project(point(42, -5)),
      asphalt: true
    };
    const bend: Road = { start: axis.end, end: project(point(46, -9)), asphalt: false };
    const last: Road = { start: project(point(48, -9)), end: bend.end, asphalt: false };
    // The bounding box overlaps the southeast corner but the diagonal misses it.
    const diagonal: Road = {
      start: project(point(48, -20)),
      end: project(point(60, -9)),
      asphalt: true
    };
    const beyond: Road = { start: axis.start, end: project(point(-70, -5)), asphalt: true };
    const result = measureFrontage(
      shape,
      [last, diagonal, axis, bend, beyond],
      shape.sides,
      unproject
    );
    expect(result.roads).toHaveLength(3);
    expect(result.roads).toEqual(expect.arrayContaining([axis, bend, last]));
    expect(result.asphaltM).toBeCloseTo(40);
    expect(result.roadM).toBeCloseTo(40);
  });

  it('shows a perpendicular gravel dead end without inferring frontage or a route', () => {
    const { byCode, project, unproject } = buildOfferGeometry([main]);
    const shape = byCode.get('A')!;
    const approach: Road = {
      start: project(point(5, 100)),
      end: project(point(5, 21)),
      asphalt: false
    };
    const across = { start: project(point(-60, 31)), end: project(point(90, 31)), asphalt: true };
    const result = measureFrontage(shape, [approach], shape.sides, unproject);
    expect(result.roads).toEqual([approach]);
    expect([result.roadM, result.asphaltM, result.exit]).toEqual([undefined, undefined, undefined]);
    expect(measureFrontage(shape, [approach, across], shape.sides, unproject).roads).toEqual([
      approach,
      across
    ]);
  });

  it('wraps across the first corner: 20 + 40 m put the exit 10 m from it', () => {
    expect(measure([horizontal(-5, 45), { start: [-5, -5], end: [-5, 25], asphalt: true }]))
      .toMatchInlineSnapshot(`
      {
        "asphalt": "20.00",
        "exit": [
          10,
          -5,
        ],
        "perimeter": 120,
        "road": "60.00",
      }
    `);
  });
  it('subtracts a partial shared side and chooses the longer of the two remaining runs', () => {
    expect(measure([horizontal(0, 40)], [main, parcel('B', box(10, -3, 16, 0))]))
      .toMatchInlineSnapshot(`
      {
        "asphalt": "0.00",
        "exit": [
          28,
          -5,
        ],
        "perimeter": 120,
        "road": "34.00",
      }
    `);
  });
  it('keeps a narrow strip of asphalt, ignores a single point and counts each metre once', () => {
    expect(
      measure([
        horizontal(-10, 0, true),
        horizontal(0, 5),
        horizontal(5.02, 5, true),
        horizontal(5.02, 40),
        horizontal(0, 40, true, -8)
      ])
    ).toMatchInlineSnapshot(`
      {
        "asphalt": "0.02",
        "exit": [
          20,
          -5,
        ],
        "perimeter": 120,
        "road": "40.00",
      }
    `);
  });
  it('excludes a seam, keeps disconnected rings separate and measures on the boundary', () => {
    const a = parcel('A', box(0, 0, 8, 10), box(8, 0, 20, 10), box(30, 0, 60, 10));
    expect(measure([{ start: [0, -4], end: [60, -10], asphalt: true }], [a]))
      .toMatchInlineSnapshot(`
      {
        "asphalt": "50.00",
        "exit": [
          45,
          -8.5,
        ],
        "perimeter": 140,
        "road": "50.00",
      }
    `);
  });
  it('does not cross water or another parcel even with a gap before it', () => {
    expect(
      measure(
        [horizontal(0, 40)],
        [main, parcel('B', box(0, -4, 22, -2))],
        [horizontal(22, 40, false, -3)]
      )
    ).toMatchInlineSnapshot(`
      {
        "asphalt": undefined,
        "exit": undefined,
        "perimeter": 120,
        "road": undefined,
      }
    `);
  });
  it('clips at a crossing between road and obstacle, even without a vertex there', () => {
    expect(measure([horizontal(0, 40)], [main], [{ start: [0, -3], end: [40, -11] }]))
      .toMatchInlineSnapshot(`
      {
        "asphalt": "0.00",
        "exit": [
          25,
          -5,
        ],
        "perimeter": 120,
        "road": "30.00",
      }
    `);
  });
  it('omits an ambiguous exit when opposite sides tie', () => {
    expect(measure([horizontal(0, 40), horizontal(0, 40, true, 25)]).exit).toBeUndefined();
  });
  it('does not infer a frontage from an isolated sliver at a dead end', () => {
    expect(measure([horizontal(-10, 0.4, true)]).road).toBeUndefined();
  });
});
