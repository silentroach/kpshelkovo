import { expect, it } from 'vitest';

import type { EditorialPosition } from '@/lib/geometry/editorial-types';

import type { RoadNetwork } from '../road-network-types';
import { locate, routesTo } from '../routing';
import { routingSegments } from '../routing-network';

const streets: RoadNetwork = {
  bounds: [55, 37, 56, 38],
  nodes: new Map([
    ['osm:1', { position: [37, 55] }],
    ['osm:2', { position: [37.002, 55] }],
    ['osm:3', { position: [37.001, 55.001] }],
    ['osm:4', { position: [37.002, 55] }],
    ['osm:5', { position: [37.003, 55] }]
  ]),
  ways: [
    {
      source: 'osm',
      id: 1,
      nodes: ['osm:1', 'osm:2'],
      tags: { oneway: 'yes', foot: 'no' }
    },
    { source: 'osm', id: 2, nodes: ['osm:1', 'osm:3', 'osm:2'], tags: {} },
    { source: 'local', id: 'spur', nodes: ['osm:4', 'osm:5'] }
  ]
};
const rectangle = (
  west: number,
  east: number,
  south = 54.999,
  north = 55.002
): readonly EditorialPosition[] => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south]
];
const boundary = [rectangle(36.999, 37.004)];
const asphalt = `
- - [36.999,54.999]
  - [37.0005,54.999]
  - [37.0005,55.0003]
  - [37.0015,55.0003]
  - [37.0015,54.999]
  - [37.004,54.999]
  - [37.004,55.002]
  - [36.999,55.002]
  - [36.999,54.999]`;

it('preserves direction and access on partial edges through two changes of surface', () => {
  const segments = routingSegments(streets, asphalt, boundary);
  const from = locate(segments, [37, 55])!;
  const to = locate(segments, [37.0019, 55])!;
  const direct = routesTo(segments, to, 'drive')(from)!;
  expect(direct.meters).toBeCloseTo(121, 0);
  expect(direct.asphaltM).toBeCloseTo(57.4, 0);
  expect(routesTo(segments, to, 'paved')(from)).toBeUndefined();
  const top = locate(segments, [37.001, 55.001])!;
  const loop = routesTo(segments, top, 'paved')(from)!;
  expect(loop.asphaltM).toBeCloseTo(128, 0);
  expect(routesTo(segments, to, 'walk')(from)).toBeUndefined();
  expect(routesTo(segments, from, 'drive')(to)!.meters).toBeGreaterThan(direct.meters);
});

it('allows a longer paved way to the same goal and respects a walking restriction', () => {
  const segments = routingSegments(
    {
      ...streets,
      ways: streets.ways.slice(0, 2)
    },
    asphalt,
    boundary
  );
  const from = locate(segments, [37, 55])!;
  const to = locate(segments, [37.002, 55])!;
  const direct = routesTo(segments, to, 'drive')(from)!;
  const detour = routesTo(segments, to, 'paved')(from)!;
  expect(detour.meters).toBeGreaterThan(direct.meters);
  expect(detour.asphaltM).toBe(detour.meters);
  expect(routesTo(segments, to, 'walk')(from)).toEqual(detour);
});

it('keeps both endpoints on a single segment and respects motor vehicle restrictions', () => {
  const segments = routingSegments(
    {
      ...streets,
      ways: [{ source: 'osm', id: 123, nodes: ['osm:1', 'osm:2'], tags: { motor_vehicle: 'no' } }]
    },
    asphalt,
    boundary
  );
  const from = locate(segments, [37.00075, 55])!;
  const to = locate(segments, [37.00125, 55])!;
  expect(routesTo(segments, to, 'drive')(from)).toBeUndefined();
  expect(routesTo(segments, to, 'walk')(from)?.meters).toBeCloseTo(31.9, 0);
});

it('does not join equal coordinates, including when picking a target', () => {
  const segments = routingSegments(streets, asphalt, boundary);
  expect(locate(segments, [37.003, 55])).toBeDefined();
  const from = locate(segments, [37, 55])!;
  const to = locate(segments, [37.003, 55])!;
  expect(locate(segments, [37.002, 55])).toBeUndefined();
  expect(routesTo(segments, to, 'drive')(from)).toBeUndefined();
});

it('keeps disjoint parts of an edge crossing the outer ring and a hole', () => {
  const segments = routingSegments({ ...streets, ways: streets.ways.slice(0, 1) }, asphalt, [
    rectangle(37.0001, 37.0019),
    rectangle(37.0008, 37.0012, 54.9999, 55.0001)
  ]);
  expect(
    segments.map(({ start, end, asphalt, drive, walk }) => [
      start.point[0],
      end.point[0],
      asphalt,
      drive,
      walk
    ])
  ).toMatchInlineSnapshot(`
    [
      [
        37.0001,
        37.0005,
        true,
        "forward",
        "none",
      ],
      [
        37.0005,
        37.0008,
        false,
        "forward",
        "none",
      ],
      [
        37.0012,
        37.0015,
        false,
        "forward",
        "none",
      ],
      [
        37.0015,
        37.0019,
        true,
        "forward",
        "none",
      ],
    ]
  `);
  const from = locate(segments, [37.0002, 55])!;
  const to = locate(segments, [37.0017, 55])!;
  expect(routesTo(segments, to, 'drive')(from)).toBeUndefined();
});

it('blocks an internal gate but keeps the approach to a gate beyond the boundary', () => {
  const network: RoadNetwork = {
    ...streets,
    nodes: new Map(streets.nodes).set('osm:1', {
      position: [37, 55],
      tags: { barrier: 'lift_gate' }
    }),
    ways: [{ source: 'local', id: 'entrance', nodes: ['osm:1', 'osm:2'] }]
  };
  const inside = routingSegments(network, asphalt, boundary);
  const clipped = routingSegments(network, asphalt, [rectangle(37.0001, 37.004)]);
  for (const mode of ['drive', 'walk'] as const) {
    expect(inside.every((segment) => segment[mode] === 'none')).toBe(true);
    expect(
      routesTo(clipped, locate(clipped, [37.0001, 55])!, mode)(locate(clipped, [37.002, 55])!)
    ).toBeDefined();
  }
});
