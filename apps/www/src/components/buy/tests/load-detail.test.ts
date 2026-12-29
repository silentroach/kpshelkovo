import { afterEach, expect, it, vi } from 'vitest';

import { decodeSnapshot } from '@/components/buy/data/decode-snapshot';
import { buildDetail } from '@/components/buy/data/detail-public';
import { detailScheme, loadDetail } from '@/components/buy/data/load-detail';
import type { BuySummary } from '@/components/buy/data/types';

afterEach(() => vi.unstubAllGlobals());

it('restores the forest walk from the shared destination dictionary', () => {
  const destination = { category: 'forest-edge', name: 'Опушка леса' };
  const [row] = decodeSnapshot({
    checkpoints: {},
    destinations: { 'forest-edge': destination },
    rows: [
      {
        parcel: { code: 'SHR-A1', part: 'shr', features: [], cadastral: '50:01:000001:1' },
        offer: { source: 'developer', status: 'available', price: 4_000_000 },
        scheme: { rings: [], sharedBoundary: 0, soldCount: 0, neighbors: 0 },
        checkpoints: {},
        access: { perimeterM: 80, fullyPaved: false, walks: [['forest-edge', 120]] }
      }
    ]
  });
  expect(row?.access?.walks).toEqual([{ ...destination, slug: 'forest-edge', meters: 120 }]);
});

it('rounds forest fragments, omits editorial notes and restores wooded plots', () => {
  const base = { rings: [], soldCount: 0, sharedBoundaryM: 10 };
  const start = [0, 0] as const;
  const end = [10.126, 0] as const;
  const forest = {
    notes: 'editorial only',
    rings: [[start, end, [0, -4.239] as const]],
    contacts: [{ start, end, lengthM: 10.126, side: 1 }]
  };
  const detail = buildDetail('SHR-A1', {
    ...base,
    labelM: [10, 10],
    sides: [
      { start: [0, 20], end: start, lengthM: 20 },
      { start, end: [20, 0], lengthM: 20 }
    ],
    forest,
    neighbors: [
      { code: 'SHR-A2', rings: [], status: undefined, wooded: true },
      { code: 'SHR-A3', rings: [], status: 'sold' }
    ],
    surroundings: [{ code: 'SHR-A4', rings: [], status: 'sold', wooded: true }]
  });
  const json = JSON.stringify(detail);
  expect(json).not.toContain(forest.notes);
  const scheme = detailScheme(base, JSON.parse(json));
  expect({
    ring: scheme.forest?.rings[0],
    contact: scheme.forest?.contacts[0],
    neighbors: scheme.neighbors.map(({ wooded }) => wooded),
    surroundings: scheme.surroundings?.map(({ wooded }) => wooded)
  }).toMatchInlineSnapshot(`
    {
      "contact": {
        "end": [
          10.13,
          0,
        ],
        "lengthM": 10.13,
        "side": 1,
        "start": [
          0,
          0,
        ],
      },
      "neighbors": [
        true,
        false,
      ],
      "ring": [
        [
          0,
          0,
        ],
        [
          10.13,
          0,
        ],
        [
          0,
          -4.24,
        ],
      ],
      "surroundings": [
        true,
      ],
    }
  `);
});

it('rounds coordinates and side lengths in transit while preserving price history', async () => {
  const lengthM = 30.0496;
  const offer = { source: 'developer', status: 'available', price: 4_000_000 } as const;
  const history = [
    { on: '2026-01-01', price: 3_900_000 },
    { on: '2026-01-02', price: offer.price }
  ];
  const row: BuySummary = {
    parcel: { code: 'SHR-A1', part: 'shr', aliases: [], features: [], cadastralNumbers: [] },
    offer,
    scheme: { rings: [], neighborCount: 2, soldCount: 1, sharedBoundaryM: lengthM },
    comparison: undefined,
    checkpoints: { open: undefined, closed: undefined }
  };
  const end = [lengthM, -1.237] as const;
  const detail = buildDetail(
    row.parcel.code,
    {
      ...row.scheme,
      labelM: [15.0248, 10.768],
      sides: [{ start: [0, -1.237], end, lengthM }],
      neighbors: [
        { code: 'SHR-A2', rings: [[end]], status: undefined },
        { code: 'SHR-A3', rings: [], status: 'sold' }
      ]
    },
    { ...offer, history }
  );
  expect(detail.history[0]).toEqual(['2026-01-01', 3_900_000]);
  vi.stubGlobal('fetch', async () => Response.json(detail));
  const { offer: loaded, scheme } = await loadDetail(row);
  expect(loaded).toEqual({ ...offer, history });
  expect({
    label: scheme.labelM,
    side: scheme.sides[0],
    shared: scheme.sharedBoundaryM,
    vertex: scheme.neighbors[0]?.rings[0]?.[0],
    statuses: scheme.neighbors.map(({ status }) => status)
  }).toMatchInlineSnapshot(`
    {
      "label": [
        15.02,
        10.77,
      ],
      "shared": 30.0496,
      "side": {
        "end": [
          30.05,
          -1.24,
        ],
        "lengthM": 30.05,
        "start": [
          0,
          -1.24,
        ],
      },
      "statuses": [
        undefined,
        "sold",
      ],
      "vertex": [
        30.05,
        -1.24,
      ],
    }
  `);
});
