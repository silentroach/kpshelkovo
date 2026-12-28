import { afterEach, expect, it, vi } from 'vitest';

import { buildDetail } from '@/components/buy/data/detail-public';
import { loadDetail } from '@/components/buy/data/load-detail';
import type { BuySummary } from '@/components/buy/data/types';

afterEach(() => vi.unstubAllGlobals());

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
