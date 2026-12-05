import { describe, expect, it } from 'vitest';

import { polygonLabelCoordinates } from './polygon-label';
import type { PolygonGeometry } from './types';

describe('polygon label position', () => {
  it('unions a readonly array of Polygon and MultiPolygon without changing the input', () => {
    const geometries: readonly PolygonGeometry[] = [
      {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [0.004, 0],
              [0.0045, 0],
              [0.0045, 0.0005],
              [0.004, 0.0005],
              [0.004, 0]
            ]
          ],
          [
            [
              [0, 0],
              [0.001, 0],
              [0.001, 0.002],
              [0, 0.002],
              [0, 0]
            ]
          ]
        ]
      },
      {
        type: 'Polygon',
        coordinates: [
          [
            [0.001, 0],
            [0.002, 0],
            [0.002, 0.002],
            [0.001, 0.002],
            [0.001, 0]
          ]
        ]
      }
    ];
    const source = JSON.stringify(geometries);
    const [lng, lat] = polygonLabelCoordinates(geometries);

    expect(lng).toBeCloseTo(0.001, 8);
    expect(lat).toBeCloseTo(0.001, 8);
    expect(JSON.stringify(geometries)).toBe(source);
    expect(() => polygonLabelCoordinates([])).toThrow('Polygon has no interior label position');
  });

  it('places the label inside a concave polygon instead of its bounding-box centre', () => {
    const geometry: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [0.0009, 0],
          [0.0009, 0.0009],
          [0.0006, 0.0009],
          [0.0006, 0.0003],
          [0.0003, 0.0003],
          [0.0003, 0.0009],
          [0, 0.0009],
          [0, 0]
        ]
      ]
    };
    const [lng, lat] = polygonLabelCoordinates(geometry);

    expect(lng).toBeGreaterThan(0);
    expect(lng).toBeLessThan(0.0009);
    expect(lat).toBeGreaterThan(0);
    expect(lat).toBeLessThan(0.0009);
    expect(lat < 0.0003 || lng < 0.0003 || lng > 0.0006).toBe(true);
  });

  it('falls back to the interior label when the merged bounding-box centre lies on an outer edge', () => {
    const west = [37, 55.002] as const;
    const north = [37.001, 55.002] as const;
    const east = [37.002, 55.002] as const;
    const south = [37.002, 55] as const;
    // The projected bounding box is bisected by the diagonal from west to south.
    const label = polygonLabelCoordinates([
      { type: 'Polygon', coordinates: [[west, south, north, west]] },
      { type: 'Polygon', coordinates: [[north, south, east, north]] }
    ]);

    expect(label).toEqual(
      polygonLabelCoordinates({ type: 'Polygon', coordinates: [[west, south, east, west]] })
    );
  });

  it('keeps the label on a parcel when the group surrounds a central hole', () => {
    const rectangle = (
      west: number,
      south: number,
      east: number,
      north: number
    ): PolygonGeometry => ({
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south]
        ]
      ]
    });
    const frame = [
      rectangle(0, 0, 3, 1),
      rectangle(0, 1, 1, 2),
      rectangle(2, 1, 3, 2),
      rectangle(0, 2, 3, 3)
    ];
    const [lng, lat] = polygonLabelCoordinates(frame);

    expect(0 < lng && lng < 3 && 0 < lat && lat < 3).toBe(true);
    expect(lng < 1 || lng > 2 || lat < 1 || lat > 2).toBe(true);
  });

  it('avoids holes and leaves the source geometry untouched', () => {
    const geometry: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [0.001, 0],
          [0.001, 0.001],
          [0, 0.001],
          [0, 0]
        ],
        [
          [0.0003, 0.0003],
          [0.0007, 0.0003],
          [0.0007, 0.0007],
          [0.0003, 0.0007],
          [0.0003, 0.0003]
        ]
      ]
    };
    const original = JSON.stringify(geometry);
    const [lng, lat] = polygonLabelCoordinates(geometry);

    expect(lng).toBeGreaterThan(0);
    expect(lng).toBeLessThan(0.001);
    expect(lat).toBeGreaterThan(0);
    expect(lat).toBeLessThan(0.001);
    expect(lng < 0.0003 || lng > 0.0007 || lat < 0.0003 || lat > 0.0007).toBe(true);
    expect(JSON.stringify(geometry)).toBe(original);
  });

  it('chooses the separate part with the largest clearance from its boundary', () => {
    const geometry: PolygonGeometry = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [0, 0],
            [0.0001, 0],
            [0.0001, 0.0001],
            [0, 0.0001],
            [0, 0]
          ]
        ],
        [
          [
            [0.002, 0],
            [0.0026, 0],
            [0.0026, 0.0006],
            [0.002, 0.0006],
            [0.002, 0]
          ]
        ]
      ]
    };
    const [lng, lat] = polygonLabelCoordinates(geometry);

    expect(lng).toBeGreaterThan(0.002);
    expect(lng).toBeLessThan(0.0026);
    expect(lat).toBeGreaterThan(0);
    expect(lat).toBeLessThan(0.0006);
  });
});
