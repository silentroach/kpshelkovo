import { calculateDistance } from '@shelkovo/geo';
import { describe, expect, it } from 'vitest';

import { buildForest } from '../forest';
import { buildOfferGeometry } from '../offer-geometry';
import type { Parcel, ParcelGeometry, ParcelPosition } from '../types';

const degree = 1 / (calculateDistance(0, 0, 1, 0) * 1000);
const point = (x: number, y: number): ParcelPosition => [x * degree, y * degree];
const box = (x: number, y: number, right: number, top: number) =>
  ({
    type: 'Polygon',
    coordinates: [[point(x, y), point(x, top), point(right, top), point(right, y), point(x, y)]]
  }) satisfies ParcelGeometry;

const parcel = (code: string, ...parts: readonly ParcelGeometry[]): Parcel => ({
  code,
  aliases: [],
  part: 'shv',
  features: [],
  priceHistory: [],
  body: '',
  cadastralParts: parts.map((geometry, i) => ({ cadastralNumber: `${code}:${i}`, geometry }))
});

describe('offer geometry', () => {
  it('counts only exposed parts of a compound plot, merging forest overlaps per side', () => {
    const site = buildOfferGeometry([
      parcel('A', box(0, 0, 5, 10), box(5, 0, 10, 10)),
      parcel('B', box(10, 4, 15, 6))
    ]);
    const woods = [box(10, 1, 14, 3), box(10, 2, 14, 8), box(5, 10, 40, 15)];
    const forest = buildForest(
      woods.map(({ coordinates }) => coordinates.map((ring) => ring.map(site.project)))
    );
    const geometry = site.byCode.get('A')!;
    const { scheme, path } = forest(geometry, ...geometry.labelM, 10, 10);
    expect(path).toBeUndefined();
    expect(scheme?.rings.flat().every(([x]) => x <= geometry.labelM[0] + 10)).toBe(true);
    const sides = scheme!.contacts.map(
      ({ side, lengthM }) => `${lengthM.toFixed(2)} of ${geometry.sides[side]!.lengthM.toFixed(2)}`
    );
    expect(sides.sort()).toMatchInlineSnapshot(`
      [
        "2.00 of 10.00",
        "3.00 of 10.00",
        "5.00 of 10.00",
      ]
    `);
  });

  it('skips zero-length routes without counting corners or crossings as shared sides', () => {
    const site = buildOfferGeometry([parcel('A', box(0, 0, 10, 10))]);
    const geometry = site.byCode.get('A')!;
    const measure = (x: number, y: number) => {
      const wood = box(x, y, 20, 20);
      return buildForest([wood.coordinates.map((ring) => ring.map(site.project))])(
        geometry,
        ...geometry.labelM,
        12,
        12
      );
    };
    for (const result of [measure(10, 10), measure(5, 5)]) {
      expect(result.scheme?.contacts).toHaveLength(0);
      expect(result.path).toBeUndefined();
    }
    const gap = measure(10.006, 3);
    expect(gap.scheme?.contacts).toHaveLength(0);
    expect(gap.path!.end[0] - gap.path!.start[0]).toBeCloseTo(0.006, 6);
  });

  it('joins parts without the seam, clipping partial sides and counting repeated boundaries once', () => {
    const result = buildOfferGeometry([
      parcel('A', box(0, 0, 5, 10), box(5, 0, 10, 10)),
      parcel('B', box(10, -3, 15, 4), box(10, -3, 15, 4)),
      parcel('C', box(10, 3, 14, 7)),
      parcel('D', box(2, 10, 8, 15)),
      parcel('E', box(5, 2, 6, 6))
    ]).byCode.get('A')!;
    expect(result.rings).toHaveLength(1);
    expect(result.neighbors.map(({ code, lengthM }) => `${code}:${lengthM.toFixed(2)}`))
      .toMatchInlineSnapshot(`
      [
        "B:4.00",
        "C:4.00",
        "D:6.00",
      ]
    `);
    expect(result.sharedBoundaryM).toBeCloseTo(13, 6);
  });

  it('applies the strict metre threshold per position after summing disjoint pieces', () => {
    const { byCode: result } = buildOfferGeometry([
      parcel('A', box(0, 0, 10, 10)),
      parcel('corner', box(10, 10, 12, 12)),
      parcel('exact', box(10, 0, 12, 1)),
      parcel('over', box(10, 2, 12, 3.001)),
      parcel('split', box(10, 4, 12, 4.6), box(10, 6, 12, 6.6))
    ]);
    expect(result.get('A')!.neighbors.map(({ code }) => code)).toEqual(['over', 'split']);
    expect(result.get('split')!.sharedBoundaryM).toBeCloseTo(1.2, 6);
  });

  it('accepts millimetre discrepancies but not a gap of six millimetres', () => {
    const { byCode: result } = buildOfferGeometry([
      parcel('A', box(0, 0, 10, 10)),
      parcel('near', box(10.004, 0, 15, 4)),
      parcel('far', box(10.006, 5, 15, 10))
    ]);
    expect(result.get('A')!.neighbors.map(({ code }) => code)).toEqual(['near']);
    expect(result.get('near')!.sharedBoundaryM).toBeCloseTo(4, 6);
  });

  it('keeps the unshifted geographic label and a common east/north scale', () => {
    const { byCode: result } = buildOfferGeometry([
      parcel('A', box(-5, -5, 5, 5)),
      parcel('B', box(5, -5, 15, 5))
    ]);
    const a = result.get('A')!;
    expect(a.label.map(Math.abs)).toEqual([0, 0]);
    expect(result.get('B')!.labelM[0] - a.labelM[0]).toBeCloseTo(10, 3);
  });
});
