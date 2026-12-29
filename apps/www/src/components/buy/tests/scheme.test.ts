import { render } from 'svelte/server';
import { expect, it } from 'vitest';

import { buildDetail } from '@/components/buy/data/detail-public';
import { detailScheme, withDetail } from '@/components/buy/data/load-detail';
import type { BuyRow, BuySummary } from '@/components/buy/data/types';
import { directions, schemeLayout, silhouette } from '@/components/buy/parcel/scheme';
import type { Point } from '@/components/buy/parcel/scheme-types';
import Scheme from '@/components/buy/parcel/Scheme.svelte';

const rectangle = (x: number, y: number, width: number, height: number): readonly Point[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
  [x, y]
];

it('joins both road surfaces outside the parcel and places the dimension inside', () => {
  const plan = schemeLayout({
    rings: [rectangle(0, 0, 40, 30)],
    sides: [{ start: [0, 30], end: [40, 30], lengthM: 40 }],
    labelM: [20, 15],
    sharedBoundaryM: 0,
    soldCount: 0,
    neighbors: [],
    roads: [
      { start: [0, 35], end: [10, 35], asphalt: true },
      { start: [10, 35], end: [40, 35], asphalt: false }
    ]
  });
  const [asphalt, gravel] = plan.roads;
  expect(asphalt!.end).toEqual(gravel!.start);
  expect(plan.junctions.map(({ point }) => point)).toEqual([asphalt!.end]);
  const north = Math.min(...plan.vertices.map(([, y]) => y));
  expect(asphalt!.start[1] + plan.roadWidth / 2).toBeLessThan(north);
  expect(plan.measures[0]!.y).toBeGreaterThan(north);
});

it('places the 37.8 m label inside the plot along a sloping roadside', () => {
  const start: Point = [0, 0];
  const end: Point = [-14.79, 34.73];
  const { measures, vertices } = schemeLayout({
    rings: [[start, end, [-39.91, 32.26], [-27.22, -5.07], start]],
    sides: [{ start, end, lengthM: 37.76 }],
    roads: [{ start: [-10.23, 34.11], end: [2.71, 2.66], asphalt: false }],
    labelM: [-18.54, 10.09],
    sharedBoundaryM: 0,
    soldCount: 0,
    neighbors: []
  });
  const { x, y, text } = measures[0]!;
  expect(text).toBe('37,8');
  // Inside this convex plot, the label center lies to the left of each edge on screen.
  for (const [i, [ax, ay]] of vertices.entries()) {
    const [bx, by] = vertices[(i + 1) % vertices.length]!;
    expect((bx - ax) * (y - ay) - (by - ay) * (x - ax)).toBeLessThan(0);
  }
});

it('keeps the opposite dimension outside even within a long diagonal road’s bounding box', () => {
  const plan = schemeLayout({
    rings: [rectangle(0, 0, 40, 30)],
    sides: [{ start: [0, 30], end: [40, 30], lengthM: 40 }],
    labelM: [20, 15],
    sharedBoundaryM: 0,
    soldCount: 0,
    neighbors: [],
    roads: [{ start: [-200, -64], end: [200, 36], asphalt: true }]
  });
  expect(plan.measures[0]!.y).toBeLessThan(Math.min(...plan.vertices.map(([, y]) => y)));
});

it('draws separate forest contacts but reports one length per side on the card and in the row', () => {
  const scheme: BuyRow['scheme'] = {
    rings: [rectangle(0, 0, 30, 30)],
    sides: [
      { start: [30, 30], end: [0, 30], lengthM: 30 },
      { start: [30, 30], end: [30, 15], lengthM: 15 },
      { start: [30, 15], end: [30, 0], lengthM: 15 }
    ],
    labelM: [15, 15],
    sharedBoundaryM: 0,
    soldCount: 0,
    neighbors: [],
    forest: {
      rings: [rectangle(0, 30, 10, 5), rectangle(20, 30, 10, 5), rectangle(30, 0, 5, 30)],
      contacts: [
        { start: [30, 30], end: [20, 30], side: 0, lengthM: 10 },
        { start: [30, 30], end: [30, 15], side: 1, lengthM: 15 },
        { start: [30, 15], end: [30, 0], side: 2, lengthM: 15 },
        { start: [10, 30], end: [0, 30], side: 0, lengthM: 10 }
      ]
    }
  };
  const parcel = {
    code: 'SHR-A1',
    aliases: [],
    part: 'shr',
    features: [],
    cadastralNumbers: []
  } as const;
  const loaded = detailScheme(scheme, buildDetail(parcel.code, scheme));
  for (const card of [false, true]) {
    const row = { parcel, checkpoints: {}, scheme: card ? scheme : loaded };
    const plan = schemeLayout(row.scheme);
    expect(plan.forest?.edge.match(/M/g)).toHaveLength(4);
    expect(plan.measures).toHaveLength(3);
    const { body } = render(Scheme, { props: { row, card } });
    expect(body.match(/≈[^<]+/g)?.map((text) => text.replaceAll(' ', '·'))).toMatchInlineSnapshot(`
      [
        "≈·20·м",
        "≈·15·м +·15·м",
      ]
    `);
    expect(plan.forest?.boundaries.map(({ direction }) => direction)).toEqual(['С', 'В']);
  }
});

it('links offers and information pages in the drawing and unlabelled list only on the card', () => {
  const row: BuyRow = {
    parcel: {
      code: 'SHR-A1',
      aliases: [],
      part: 'shr',
      features: [],
      cadastralNumbers: [],
      areaM2: 900
    },
    offer: { source: 'developer', status: 'available', price: 900000, history: [] },
    unitPrice: 100000,
    checkpoints: {},
    scheme: {
      rings: [rectangle(0, 0, 30, 30)],
      sides: [],
      labelM: [15, 15],
      sharedBoundaryM: 61,
      soldCount: 1,
      neighbors: [
        { code: 'SHR-A2', rings: [rectangle(-30, 0, 30, 30)], status: 'sold', available: true },
        { code: 'SHR-A3', rings: [rectangle(30, 0, 30, 30)], status: 'sold', wooded: true },
        { code: 'SHR-A4', rings: [rectangle(0, 30, 1, 1)], status: 'available', available: true }
      ]
    }
  };
  for (const card of [false, true]) {
    const { body } = render(Scheme, { props: { row, card } });
    const [drawing, ...rest] = body.split('</svg>');
    const list = rest.join('</svg>');
    expect(drawing?.match(/href="[^"]+"/g) ?? []).toEqual(
      card ? ['href="/buy/river/a2/"', 'href="/map/river/a3/"', 'href="/buy/river/a4/"'] : []
    );
    expect(list).toContain('A4');
    expect(list).toContain('A3');
    expect(body).not.toContain('≈');
    expect(list.match(/href="[^"]+"/g) ?? []).toEqual(card ? ['href="/buy/river/a4/"'] : []);
  }
});

it('links a labelled offer across the road only on the card after loading details', () => {
  const offer = { source: 'developer', status: 'available', price: 900000 } as const;
  const summary: BuySummary = {
    parcel: { code: 'SHV-E33', part: 'shv', aliases: [], features: [], cadastralNumbers: [] },
    offer,
    checkpoints: {},
    scheme: {
      rings: [rectangle(0, 0, 30, 30)],
      neighborCount: 0,
      soldCount: 0,
      sharedBoundaryM: 0
    }
  };
  const detail = buildDetail(
    summary.parcel.code,
    {
      ...summary.scheme,
      labelM: [15, 15],
      sides: [],
      neighbors: [],
      roads: [{ start: [34, 0], end: [34, 30], asphalt: true }],
      forest: { rings: [rectangle(38, 0, 10, 10)], contacts: [] },
      surroundings: [
        { code: 'SHV-E18', rings: [rectangle(38, 0, 30, 30)], status: 'sold', available: true }
      ]
    },
    { ...offer, history: [] }
  );
  const row = withDetail(summary, detail);
  expect(row.scheme.surroundings?.[0]?.available).toBe(true);
  for (const card of [false, true]) {
    const { body } = render(Scheme, { props: { row, card } });
    expect(body).toMatch(/<text[^>]*>\s*E18\s*<\/text>/);
    expect(body.includes('href="/buy/village/e18/"')).toBe(card);
    expect(body).not.toContain('≈');
  }
});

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
        rings: [rectangle(-40, 10, 40, 30)]
      },
      {
        code: 'SHV-A2',
        status: 'sold',
        rings: [rectangle(-40, -20, 40, 30)]
      },
      {
        code: 'SHV-A3',
        status: 'reserved',
        rings: [rectangle(0, 30, 35, 30)]
      },
      {
        code: 'SHV-A4',
        status: undefined,
        rings: [rectangle(0, -30, 35, 30)]
      }
    ]
  });
  expect(plan.measures).toHaveLength(5);
  const numbers = [...plan.measures, ...plan.neighbors.flatMap(({ label }) => label ?? [])];
  const [, , width, height] = plan.viewBox.split(' ').map(Number);
  const halo = 10;
  for (const { x, y } of directions) {
    expect(Math.abs(x) + halo).toBeLessThan(width! / 2);
    expect(Math.abs(y) + halo).toBeLessThan(height! / 2);
    const gap = x ? Math.abs(x) - plan.mask.width / 2 : Math.abs(y) - plan.mask.height / 2;
    expect(gap - halo).toBeGreaterThanOrEqual(4);
  }
  for (const { x, y, rx, ry } of numbers) {
    expect(Math.abs(x) + rx).toBeLessThanOrEqual(plan.mask.width / 2);
    expect(Math.abs(y) + ry).toBeLessThanOrEqual(plan.mask.height / 2);
  }
  const left = Math.min(...plan.vertices.map(([x]) => x));
  const top = Math.min(...plan.vertices.map(([, y]) => y));
  expect(
    plan.neighbors.map(({ label }) => {
      if (!label) {
        return 'missing';
      }
      if (label.x + label.rx < left) {
        return label.y < 0 ? 'northwest' : 'southwest';
      }
      if (label.y + label.ry < top) {
        return 'north';
      }
      if (label.y - label.ry > -top) {
        return 'south';
      }
      return 'unexpected';
    })
  ).toEqual(['northwest', 'southwest', 'north', 'south']);
});

it('centers a cropped neighbor away from the sloping boundary', () => {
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
        ]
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
