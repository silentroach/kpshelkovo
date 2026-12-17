import { expect, it } from 'vitest';

import { schemeLayout, silhouette } from '../scheme';
import type { Point } from '../scheme-types';

const rectangle = (x: number, y: number, width: number, height: number): readonly Point[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
  [x, y]
];

it('keeps both labels west of a split boundary and north above the plot', () => {
  const ring: readonly Point[] = [
    [0, 0],
    [35, 0],
    [35, 30],
    [0, 30],
    [0, 10],
    [0, 0]
  ];
  const plan = schemeLayout({
    rings: [ring],
    sides: ring.slice(1).map((end, i) => {
      const start = ring[i]!;
      return { start, end, lengthM: Math.hypot(end[0] - start[0], end[1] - start[1]) };
    }),
    labelM: [17.5, 15],
    sharedBoundaryM: 100,
    soldCount: 2,
    neighbors: [
      {
        code: 'SHV-A1',
        status: 'sold',
        rings: [rectangle(-40, 10, 40, 30)],
        labelM: [-20, 25],
        lengthM: 20
      },
      {
        code: 'SHV-A2',
        status: 'sold',
        rings: [rectangle(-40, -20, 40, 30)],
        labelM: [-20, -5],
        lengthM: 10
      },
      {
        code: 'SHV-A3',
        status: 'reserved',
        rings: [rectangle(0, 30, 35, 30)],
        labelM: [17.5, 45],
        lengthM: 35
      },
      {
        code: 'SHV-A4',
        status: undefined,
        rings: [rectangle(0, -30, 35, 30)],
        labelM: [17.5, -15],
        lengthM: 35
      }
    ]
  });
  expect(plan.measures).toHaveLength(5);
  const left = Math.min(...plan.vertices.map(([x]) => x));
  const top = Math.min(...plan.vertices.map(([, y]) => y));
  expect(
    plan.neighbors.map(({ label }) => {
      if (!label) return 'missing';
      if (label.x + label.rx < left) return label.y < 0 ? 'northwest' : 'southwest';
      if (label.y + label.ry < top) return 'north';
      if (label.y - label.ry > -top) return 'south';
      return 'unexpected';
    })
  ).toEqual(['northwest', 'southwest', 'north', 'south']);
});

it('centers a cropped neighbor away from the sloping boundary, even with its anchor off screen', () => {
  const ring: readonly Point[] = [
    [-20, -20],
    [20, -20],
    [20, 10],
    [-20, 20],
    [-20, -20]
  ];
  const { neighbors } = schemeLayout({
    rings: [ring],
    sides: [{ start: [-20, 20], end: [20, 10], lengthM: Math.hypot(40, 10) }],
    labelM: [0, 0],
    sharedBoundaryM: Math.hypot(40, 10),
    soldCount: 0,
    neighbors: [
      {
        code: 'SHR-K1',
        status: 'available',
        rings: [
          [
            [-20, 20],
            [20, 10],
            [100, 90],
            [0, 90],
            [-20, 20]
          ]
        ],
        labelM: [42, 60],
        lengthM: Math.hypot(40, 10)
      }
    ]
  });
  const label = neighbors[0]!.label!;
  expect(Math.abs(label.x)).toBeLessThan(45);
  expect(label.y).toBeGreaterThan(-91);
  expect(label.y + label.ry).toBeLessThan((label.x - label.rx) / 4 - 46.5 - 5);
});

it('fits individual silhouettes but keeps the same scale in comparison', () => {
  const small = [rectangle(-30, 5, 10, 20)];
  const large = [rectangle(50, -10, 40, 30)];
  const span = (shape: ReturnType<typeof silhouette>) => Number(shape.viewBox.split(' ')[2]);
  expect(span(silhouette(small))).toBeLessThan(span(silhouette(large)));
  expect(span(silhouette(small, 40))).toBe(span(silhouette(large, 40)));
});
