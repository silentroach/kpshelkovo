import { createLineSplitter } from '@shelkovo/geo';
import { expect, it } from 'vitest';

import type { Road } from '../frontage-types';
import type { OfferPoint, OpenSide } from '../offer-geometry-types';
import { centerSchemeRoads } from '../scheme-roads';

const side = (start: OfferPoint, end: OfferPoint): OpenSide => ({
  start,
  end,
  lengthM: Math.hypot(end[0] - start[0], end[1] - start[1]),
  outward: 1
});
const junction: OfferPoint = [40, 0];
const road: Road = { start: [0, 0], end: junction, asphalt: false };
const south = side([0, -3], [40, -3]);
const north = side([40, 7], [0, 7]);

it('moves a shared T once, keeps a dead end transverse and preserves the fraction of a surface cut', () => {
  const cut: OfferPoint = [10, 0];
  const roads: Road[] = [
    { start: road.start, end: cut, asphalt: false },
    { start: cut, end: junction, asphalt: true },
    { start: junction, end: [40, 40], asphalt: true },
    { start: [40, -40], end: junction, asphalt: true }
  ];
  const sides = [south, north, side([36, -40], [36, 40]), side([46, 40], [46, -40])];
  const drawing = centerSchemeRoads(roads, sides, () => false, new Set([cut]));
  expect(drawing.map(({ start, end, asphalt }) => `${start} → ${end} (${asphalt})`))
    .toMatchInlineSnapshot(`
      [
        "0,2 → 10.25,2 (false)",
        "10.25,2 → 41,2 (true)",
        "41,2 → 41,40 (true)",
        "41,-40 → 41,2 (true)",
      ]
    `);
  expect(junction).toEqual([40, 0]);
});

it('requires two consistent sections inside a plausible corridor', () => {
  const draw = (sides: readonly OpenSide[]) =>
    centerSchemeRoads([road], sides, () => false, new Set())[0]!.start;
  expect(draw([south, side([0, 7], [21, 7])])).toEqual([0, 2]);
  for (const opposite of [
    side([0, 7], [15, 7]), // Only one section.
    side([0, 5], [40, 8]), // Centres diverge by 0.75 m.
    side([0, 12], [40, 12]), // Too wide.
    side([0, 9], [40, 9]) // Would require a 3 m shift.
  ]) {
    expect(draw([south, opposite])).toEqual(road.start);
  }
});

it('reverts the shared endpoint on every branch if a moved axis crosses an obstacle', () => {
  const split = createLineSplitter([
    [
      [
        [15, 1],
        [25, 1],
        [25, 3],
        [15, 3],
        [15, 1]
      ]
    ]
  ]);
  const roads: Road[] = [road, { start: junction, end: [40, 40], asphalt: true }];
  expect(
    centerSchemeRoads(
      roads,
      [south, north],
      (a, b) => split([a, b]).some((part) => part.inside),
      new Set()
    )
  ).toEqual(roads);
});
