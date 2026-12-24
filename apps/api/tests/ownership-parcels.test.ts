import { RawParcelSchema } from '@shelkovo/parcels/raw';
import { describe, expect, it } from 'vitest';

import { ownershipParcels } from '../scripts/ownership-parcels.ts';

const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [37, 55],
      [37.01, 55],
      [37.01, 55.01],
      [37, 55]
    ]
  ]
};
const parcels = [
  RawParcelSchema.parse({
    code: 'SHR-L1',
    aliases: ['SHR-L3', 'SHR-L2'],
    cadastral_number: '50:33:0000000:1',
    geometry,
    area_m2: 1200,
    status: 'available',
    price_history: [{ on: '2026-09-22', price: 1_000_000 }]
  }),
  RawParcelSchema.parse({
    code: 'SHF-P1',
    cadastral_parts: [
      { cadastral_number: '50:33:0000000:3', geometry },
      { cadastral_number: '50:33:0000000:2', geometry, area_m2: 612.5 }
    ]
  })
];
const registry = ownershipParcels(parcels);

describe('ownership parcel registry', () => {
  it('keeps every alias and number, with known areas only for parts of a group', () => {
    expect(JSON.parse(JSON.stringify(registry))).toMatchInlineSnapshot(`
      [
        {
          "aliases": [],
          "code": "SHF-P1",
          "parts": [
            {
              "areaM2": 612.5,
              "cadastralNumber": "50:33:0000000:2",
            },
            {
              "cadastralNumber": "50:33:0000000:3",
            },
          ],
        },
        {
          "aliases": [
            "SHR-L2",
            "SHR-L3",
          ],
          "code": "SHR-L1",
          "parts": [
            {
              "cadastralNumber": "50:33:0000000:1",
            },
          ],
        },
      ]
    `);
  });

  it('is independent of source order, price history and sale status', () => {
    const updated = parcels.toReversed().map((parcel) => ({
      ...parcel,
      aliases: parcel.aliases.toReversed(),
      cadastral_parts: parcel.cadastral_parts?.toReversed(),
      status: 'sold' as const,
      price_history: [{ on: '2026-10-03', price: 2_000_000 }]
    }));
    expect(ownershipParcels(updated)).toEqual(registry);
  });
});
