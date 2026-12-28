import { toWebMercator } from '@shelkovo/geo';
import { describe, expect, it } from 'vitest';

import { buildParcelDetailsPayload } from '../details-public';
import { buildParcelMapPayload, splitParcelMapPayload } from '../map-public';
import { ParcelMapPublicSchema } from '../map-public-schema';
import { mapRawParcel } from '../mapper';
import { RawParcelSchema } from '../raw-schema';
import { PARCEL_PARTS, type ParcelPart } from '../schema';
import { parcelRecordPath } from '../source';
import type { Parcel, ParcelPolygon } from '../types';

const parcel: Parcel = {
  code: 'SHR-L43',
  aliases: ['SHR-L44'],
  part: 'shr',
  cadastralParts: [
    {
      cadastralNumber: '50:33:0000000:43',
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [37, 55],
              [37.01, 55],
              [37.01, 55.01],
              [37, 55]
            ]
          ],
          [
            [
              [37.02, 55.02],
              [37.03, 55.02],
              [37.03, 55.03],
              [37.02, 55.02]
            ]
          ]
        ]
      }
    }
  ],
  areaM2: 1500,
  status: 'available',
  features: ['meadow'],
  priceHistory: [{ on: '2026-09-22', price: 9000000 }],
  body: 'Редакционная заметка'
};

const rectangle = (west: number, south: number, east: number, north: number): ParcelPolygon => [
  [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south]
  ]
];
const adjacentPolygons = [rectangle(0, 0, 0.001, 0.002), rectangle(0.001, 0, 0.002, 0.002)];
const compound: Parcel = {
  ...parcel,
  cadastralParts: adjacentPolygons.map((coordinates, index) => ({
    cadastralNumber: `50:33:0000000:${43 + index}`,
    geometry: { type: 'Polygon', coordinates }
  }))
};

describe('parcel public payloads', () => {
  it.each([false, true])(
    'omits a price for a different composition in both map payloads (house=%s)',
    (house) => {
      for (const source of [
        {
          ...parcel,
          house: house ? {} : undefined,
          priceHistory: [{ on: '2026-09-22', price: 3_000_000, house: !house }]
        },
        { ...parcel, house: house ? {} : undefined, lastPriceHouse: !house }
      ]) {
        expect(buildParcelMapPayload([source])[0]?.price).toBeUndefined();
        const price = buildParcelDetailsPayload(source).price;
        expect(price.last).toBeUndefined();
        expect(price.history).toEqual(source.priceHistory.map(({ on, price }) => [on, price]));
      }
    }
  );

  it.each(['reserved', 'sold', 'unavailable', undefined] as const)(
    'publishes only the current offer and restores the plan after removing a listing (%s)',
    (status) => {
      const source = { ...parcel, status, house: {} };
      const listing = {
        price: 4_500_000,
        url: 'https://example.org/43',
        publishedOn: '2026-10-12',
        house: { areaM2: 125 }
      };
      const listings = new Map([[source.code, listing]]);
      const readOffer = () => {
        const { area, price, house, listing } = buildParcelMapPayload(
          [source],
          undefined,
          listings
        )[0]!;
        return { area, price, house, listing };
      };
      expect(readOffer()).toMatchInlineSnapshot(`
        {
          "area": 1500,
          "house": {
            "areaM2": 125,
          },
          "listing": {
            "price": 4500000,
            "url": "https://example.org/43",
          },
          "price": undefined,
        }
      `);
      listings.clear();
      expect(readOffer()).toEqual({
        area: 1500,
        price: status === 'reserved' ? 9000000 : undefined,
        house: {}
      });
    }
  );

  it.each(['available', 'reserved'] as const)(
    'publishes exact domain area and the final lower price shared with details for %s',
    (status) => {
      const source = mapRawParcel({
        id: parcelRecordPath(compound.code).slice(0, -3),
        body: compound.body,
        data: RawParcelSchema.parse({
          code: compound.code,
          aliases: compound.aliases,
          status,
          features: compound.features,
          cadastral_parts: compound.cadastralParts.map((part, index) => ({
            cadastral_number: part.cadastralNumber,
            geometry: part.geometry,
            area_m2: index === 0 ? 500 : 445.25
          })),
          price_history: [
            { on: '2026-09-01', price: 9000000 },
            { on: '2026-09-01', price: 3401055 }
          ]
        })
      });
      const text = JSON.stringify(
        buildParcelMapPayload([source], { offset_east_m: 0, offset_north_m: 0 })
      );
      const payload = ParcelMapPublicSchema.parse(JSON.parse(text));
      const details = buildParcelDetailsPayload(source);

      expect(payload.map(({ area, price }) => ({ area, price }))).toMatchInlineSnapshot(`
          [
            {
              "area": 945.25,
              "price": 3401055,
            },
          ]
        `);
      expect(payload[0]?.area).toBe(details.area);
      expect(payload[0]?.price).toBe(details.price.last);
      expect(text).toBe(JSON.stringify(JSON.parse(text)));
      expect(text).not.toMatch(/areaM2|priceRub|priceHistory|history|features|body|notes/u);
      expect(payload[0]?.geometry).toEqual({
        type: 'MultiPolygon',
        coordinates: adjacentPolygons
      });
      expect(payload[0]?.labelCoordinates).toEqual([0.001, 0.001]);
    }
  );

  it.each(['available', 'reserved'] as const)(
    'omits each unknown value independently for %s without deriving an area from geometry',
    (status) => {
      const payload = ParcelMapPublicSchema.parse(
        JSON.parse(
          JSON.stringify(
            buildParcelMapPayload([
              { ...parcel, status, areaM2: undefined },
              { ...parcel, status, priceHistory: [] },
              { ...parcel, status, areaM2: undefined, priceHistory: [] }
            ])
          )
        )
      );
      expect(
        payload.map((entry) =>
          Object.keys(entry).filter((key) => key === 'area' || key === 'price')
        )
      ).toMatchInlineSnapshot(`
        [
          [
            "price",
          ],
          [
            "area",
          ],
          [],
        ]
      `);
    }
  );

  it.each(['sold', 'unavailable', undefined] as const)(
    'keeps known area but omits historical prices for %s',
    (status) => {
      const text = JSON.stringify(buildParcelMapPayload([{ ...parcel, status }]));
      expect(ParcelMapPublicSchema.parse(JSON.parse(text))[0]?.area).toBe(parcel.areaM2);
      expect(text).not.toMatch(/price|history|features|body|notes/u);
    }
  );

  it.each([{ aliases: [] }, { aliases: ['SHR-L44'] }])(
    'places the common label on the internal seam with aliases $aliases',
    ({ aliases }) => {
      const [result] = buildParcelMapPayload([{ ...compound, aliases }], {
        offset_east_m: 0,
        offset_north_m: 0
      });

      expect(result?.labelCoordinates).toEqual([0.001, 0.001]);
      expect(result?.geometry).toEqual({ type: 'MultiPolygon', coordinates: adjacentPolygons });
    }
  );

  it('centers the common label across three stacked parcels even when the top one is wider', () => {
    const polygons = [
      rectangle(0.00005, 0, 0.00095, 0.001),
      rectangle(0.00005, 0.001, 0.00095, 0.002),
      rectangle(0, 0.002, 0.001, 0.003)
    ];
    const stacked: Parcel = {
      ...parcel,
      cadastralParts: polygons.map((coordinates, index) => ({
        cadastralNumber: `50:33:0000000:${43 + index}`,
        geometry: { type: 'Polygon', coordinates }
      }))
    };
    const [result] = buildParcelMapPayload([stacked], { offset_east_m: 0, offset_north_m: 0 });

    expect(result?.labelCoordinates[0]).toBeCloseTo(0.0005, 4);
    expect(result?.labelCoordinates[1]).toBeCloseTo(0.0015, 4);
  });

  it('keeps the per-polygon label for one cadastral MultiPolygon with an alias', () => {
    const geometry = { type: 'MultiPolygon' as const, coordinates: adjacentPolygons };
    const [result] = buildParcelMapPayload(
      [{ ...parcel, cadastralParts: [{ cadastralNumber: '50:33:0000000:43', geometry }] }],
      { offset_east_m: 0, offset_north_m: 0 }
    );

    expect(result?.labelCoordinates[0]).toBeCloseTo(0.0005, 8);
    expect(result?.geometry).toEqual(geometry);
    expect(result?.multipleCadastralParcels).toBeUndefined();
  });

  it('keeps the common label outside a hole in the combined territory', () => {
    const polygons: readonly ParcelPolygon[] = [
      [rectangle(0, 0, 0.006, 0.006)[0]!, rectangle(0.002, 0.002, 0.004, 0.004)[0]!],
      rectangle(0.006, 0, 0.007, 0.006)
    ];
    const [result] = buildParcelMapPayload(
      [
        {
          ...compound,
          cadastralParts: compound.cadastralParts.map((part, index) => ({
            ...part,
            geometry: { type: 'Polygon', coordinates: polygons[index]! }
          }))
        }
      ],
      { offset_east_m: 0, offset_north_m: 0 }
    );
    if (!result) {
      throw new Error('parcel missing');
    }
    const [lng, lat] = result.labelCoordinates;

    expect(lng > 0 && lng < 0.007 && lat > 0 && lat < 0.006).toBe(true);
    expect(lng < 0.002 || lng > 0.004 || lat < 0.002 || lat > 0.004).toBe(true);
    expect(result.geometry).toEqual({ type: 'MultiPolygon', coordinates: polygons });
  });

  it('considers every polygon of a cadastral part without bridging disconnected parts', () => {
    const separatePolygons = [rectangle(0, 0, 0.001, 0.001), rectangle(0.004, 0, 0.006, 0.002)];
    const lastPolygon = rectangle(0.01, 0, 0.0105, 0.0005);
    const [result] = buildParcelMapPayload(
      [
        {
          ...compound,
          cadastralParts: [
            {
              cadastralNumber: '50:33:0000000:43',
              geometry: { type: 'MultiPolygon', coordinates: separatePolygons }
            },
            {
              cadastralNumber: '50:33:0000000:44',
              geometry: { type: 'Polygon', coordinates: lastPolygon }
            }
          ]
        }
      ],
      { offset_east_m: 0, offset_north_m: 0 }
    );

    expect(result?.labelCoordinates).toEqual([0.005, 0.001]);
    expect(result?.geometry).toEqual({
      type: 'MultiPolygon',
      coordinates: [...separatePolygons, lastPolygon]
    });
  });

  it('splits one prepared payload into four validated parts without changing or duplicating geometry', () => {
    const parcels: Parcel[] = PARCEL_PARTS.map((part, index) => ({
      ...parcel,
      part,
      code: `${part.toUpperCase()}-L${index + 1}`,
      aliases: [`${part.toUpperCase()}-L${index + 10}`],
      cadastralParts: [
        {
          cadastralNumber: `50:33:0000000:${index + 1}`,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [37, 55 + index],
                [37.01, 55 + index],
                [37.01, 55.01 + index],
                [37, 55 + index]
              ]
            ]
          }
        }
      ]
    }));
    const full = buildParcelMapPayload(parcels, { offset_east_m: 5.2, offset_north_m: 3.3 });
    const parts = splitParcelMapPayload(full);
    const combined = PARCEL_PARTS.flatMap((part) =>
      ParcelMapPublicSchema.parse(JSON.parse(JSON.stringify(parts[part])))
    );

    for (const part of PARCEL_PARTS) {
      expect(ParcelMapPublicSchema.safeParse(parts[part]).success).toBe(true);
      expect(parts[part].every((entry) => entry.part === part)).toBe(true);
    }
    expect(new Set(combined.map(({ code }) => code)).size).toBe(full.length);
    expect(new Set(combined.flatMap(({ code, aliases }) => [code, ...(aliases ?? [])])).size).toBe(
      combined.reduce((count, { aliases }) => count + 1 + (aliases?.length ?? 0), 0)
    );
    expect(combined.toSorted((a, b) => a.code.localeCompare(b.code))).toEqual(
      full.toSorted((a, b) => a.code.localeCompare(b.code))
    );
  });

  it('rejects misplaced codes and aliases, unknown parts and duplicate identifiers', () => {
    const prepared = buildParcelMapPayload([parcel]);
    const entry = prepared[0]!;

    expect(() => splitParcelMapPayload([{ ...entry, part: 'shf' }])).toThrow(/SHR-L43.*shf/u);
    expect(() => splitParcelMapPayload([{ ...entry, aliases: ['SHF-L44'] }])).toThrow(
      /SHF-L44.*shr/u
    );
    expect(() => splitParcelMapPayload([{ ...entry, part: 'invalid' as ParcelPart }])).toThrow(
      /unknown parcel part/u
    );
    expect(() => splitParcelMapPayload([entry, { ...entry, aliases: [] }])).toThrow(
      /duplicate parcel code "SHR-L43"/u
    );
    expect(() =>
      splitParcelMapPayload([entry, { ...entry, code: 'SHR-L45', aliases: ['SHR-L43'] }])
    ).toThrow(/duplicate parcel code "SHR-L43"/u);
  });

  it('publishes one geometry and one label for the current parcel without editorial fields', () => {
    const payload = buildParcelMapPayload([parcel], { offset_east_m: 0, offset_north_m: 0 });

    expect(ParcelMapPublicSchema.safeParse(payload).success).toBe(true);
    expect(
      payload.map(({ code, aliases }) => ({
        code,
        aliases
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "aliases": [
            "SHR-L44",
          ],
          "code": "SHR-L43",
        },
      ]
    `);
    const label = payload[0]?.labelCoordinates;
    expect(label?.[0]).toBeGreaterThan(37.02);
    expect(label?.[0]).toBeLessThan(37.03);
    expect(label?.[1]).toBeGreaterThan(55.02);
    expect(label?.[1]).toBeLessThan(55.03);
    expect(payload[0]?.geometry).toEqual(parcel.cadastralParts[0]?.geometry);
    expect(Object.keys(JSON.parse(JSON.stringify(payload))[0] ?? {}).sort()).toMatchInlineSnapshot(`
      [
        "aliases",
        "area",
        "code",
        "geometry",
        "labelCoordinates",
        "part",
        "price",
        "status",
      ]
    `);
  });

  it.each([parcel, compound])('keeps cadastral numbers out of public map files (%#)', (input) => {
    const files = splitParcelMapPayload(buildParcelMapPayload([input]));
    for (const part of input.cadastralParts) {
      expect(JSON.stringify(files)).not.toContain(part.cadastralNumber);
    }
  });

  it.each([parcel, compound])(
    'shifts all rings and the label together without changing the source (%#)',
    (input) => {
      const source = JSON.stringify(input);
      const unchanged = buildParcelMapPayload([input], { offset_east_m: 0, offset_north_m: 0 });
      const shifted = buildParcelMapPayload([input], { offset_east_m: 5.2, offset_north_m: 3.3 });
      const again = buildParcelMapPayload([input], { offset_east_m: 5.2, offset_north_m: 3.3 });
      expect(shifted).toEqual(again);
      expect(JSON.stringify(input)).toBe(source);
      expect(input.areaM2).toBe(1500);
      expect(shifted[0]?.geometry.type).toBe('MultiPolygon');
      const original = unchanged[0]?.geometry;
      const moved = shifted[0]?.geometry;
      if (original?.type !== 'MultiPolygon' || moved?.type !== 'MultiPolygon') {
        throw new Error('MultiPolygon missing');
      }
      expect(moved.coordinates.map((polygon) => polygon.map((ring) => ring.length))).toEqual(
        original.coordinates.map((polygon) => polygon.map((ring) => ring.length))
      );
      const a = original.coordinates[0]?.[0]?.[0];
      const b = moved.coordinates[0]?.[0]?.[0];
      const labelA = unchanged[0]?.labelCoordinates;
      const labelB = shifted[0]?.labelCoordinates;
      if (!a || !b || !labelA || !labelB) {
        throw new Error('coordinates missing');
      }
      const [vertexX, vertexY] = toWebMercator(b);
      const [sourceX, sourceY] = toWebMercator(a);
      const [labelX, labelY] = toWebMercator(labelB);
      const [sourceLabelX, sourceLabelY] = toWebMercator(labelA);
      expect(vertexX - sourceX).toBeCloseTo(labelX - sourceLabelX, 2);
      expect(vertexY - sourceY).toBeCloseTo(labelY - sourceLabelY, 2);
      expect(b[0]).toBeGreaterThan(a[0]);
      expect(b[1]).toBeGreaterThan(a[1]);
      expect(JSON.stringify(shifted)).not.toMatch(/\d+\.\d{9}/);
    }
  );

  it('limits both contour and label after shifting without changing precise source or offset settings', () => {
    const precise: Parcel = {
      ...parcel,
      cadastralParts: [
        {
          cadastralNumber: '50:33:0000000:43',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [37.12345678901, 55.12345678901],
                [37.13345678901, 55.12345678901],
                [37.13345678901, 55.13345678901],
                [37.12345678901, 55.12345678901]
              ]
            ]
          }
        }
      ]
    };
    const config = { offset_east_m: 5.2, offset_north_m: 3.3 };
    const source = JSON.stringify(precise);
    const settings = JSON.stringify(config);
    const zero = buildParcelMapPayload([precise], { offset_east_m: 0, offset_north_m: 0 });
    const shifted = buildParcelMapPayload([precise], config);

    expect(JSON.stringify(zero)).not.toMatch(/\d+\.\d{9}/);
    expect(JSON.stringify(shifted)).not.toMatch(/\d+\.\d{9}/);
    expect(shifted[0]?.labelCoordinates).not.toEqual(zero[0]?.labelCoordinates);
    expect(shifted[0]?.geometry).not.toEqual(zero[0]?.geometry);
    expect(ParcelMapPublicSchema.safeParse(shifted).success).toBe(true);
    expect(JSON.stringify(precise)).toBe(source);
    expect(JSON.stringify(config)).toBe(settings);
  });

  it('names the parcel when the display offset makes its rounded contour collapse', () => {
    const first = 37.12345678;
    const fragile: Parcel = {
      ...parcel,
      cadastralParts: [
        {
          cadastralNumber: '50:33:0000000:43',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [first, 55],
                [37.1234567855, 55],
                [37.133, 55.133],
                [first, 55]
              ]
            ]
          }
        }
      ]
    };

    expect(() =>
      buildParcelMapPayload([fragile], { offset_east_m: 0, offset_north_m: 0 })
    ).not.toThrow();
    expect(() =>
      buildParcelMapPayload([fragile], { offset_east_m: 5.2, offset_north_m: 3.3 })
    ).toThrow(/parcel SHR-L43:/u);
  });

  it('rejects a non-finite display offset in the prepared payload', () => {
    expect(() =>
      buildParcelMapPayload([parcel], { offset_east_m: Infinity, offset_north_m: 0 })
    ).toThrow(/coordinates/u);
  });

  it('omits empty aliases while keeping every ring of Polygon and MultiPolygon', () => {
    const coordinates =
      parcel.cadastralParts[0]?.geometry.type === 'MultiPolygon'
        ? parcel.cadastralParts[0].geometry.coordinates[0]
        : parcel.cadastralParts[0]?.geometry.coordinates;
    if (!coordinates) {
      throw new Error('polygon missing');
    }
    const single = {
      ...parcel,
      code: 'SHR-L45',
      aliases: [],
      cadastralParts: [
        { cadastralNumber: '50:33:0000000:45', geometry: { type: 'Polygon' as const, coordinates } }
      ]
    };
    const payload = buildParcelMapPayload([parcel, single], {
      offset_east_m: 0,
      offset_north_m: 0
    });
    expect(Array.isArray(payload)).toBe(true);
    expect(payload[1]?.aliases).toBeUndefined();
    expect(payload[1]?.geometry).toEqual(single.cadastralParts[0]?.geometry);
    expect(payload[0]?.geometry).toEqual(parcel.cadastralParts[0]?.geometry);
    expect(ParcelMapPublicSchema.safeParse({ parcels: payload }).success).toBe(false);
  });

  it('publishes only the known sale status without inventing one for unknown parcels', () => {
    const config = { offset_east_m: 0, offset_north_m: 0 };
    const payload = buildParcelMapPayload(
      (['available', 'reserved', 'sold', 'unavailable', undefined] as const).map(
        (status, index) => ({ ...parcel, code: `SHR-L${43 + index}`, status })
      ),
      config
    );
    expect(payload.map(({ code, status }) => ({ code, status }))).toMatchInlineSnapshot(`
      [
        {
          "code": "SHR-L43",
          "status": "available",
        },
        {
          "code": "SHR-L44",
          "status": "reserved",
        },
        {
          "code": "SHR-L45",
          "status": "sold",
        },
        {
          "code": "SHR-L46",
          "status": "unavailable",
        },
        {
          "code": "SHR-L47",
          "status": undefined,
        },
      ]
    `);
    expect(payload[4]?.status).toBeUndefined();
  });

  it('keeps each cadastral boundary and hole while distinguishing a group from a single MultiPolygon', () => {
    const first = parcel.cadastralParts[0];
    if (!first || first.geometry.type !== 'MultiPolygon') {
      throw new Error('missing geometry');
    }
    const second = {
      cadastralNumber: '50:33:0000000:44',
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          first.geometry.coordinates[0]![0]!,
          [
            [37.001, 55.001],
            [37.002, 55.001],
            [37.002, 55.002],
            [37.001, 55.001]
          ] as const
        ]
      },
      areaM2: 500
    };
    const payload = buildParcelMapPayload(
      [{ ...parcel, code: 'SHR-E35', cadastralParts: [first, second] }, parcel],
      { offset_east_m: 0, offset_north_m: 0 }
    );
    expect(payload[0]?.multipleCadastralParcels).toBe(true);
    expect(payload[1]?.multipleCadastralParcels).toBeUndefined();
    expect(payload[0]?.geometry).toMatchObject({
      type: 'MultiPolygon',
      coordinates: [...first.geometry.coordinates, second.geometry.coordinates]
    });
    expect(payload[0]?.labelCoordinates).toHaveLength(2);
    expect(payload[0]).not.toHaveProperty('cadastralNumber');
  });
});
