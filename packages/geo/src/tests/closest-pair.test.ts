import { describe, expect, it } from 'vitest';

import { closestPair } from '../index.ts';
import type { PlanarSegment, PolygonPosition } from '../types.ts';

const segment = (start: PolygonPosition, end: PolygonPosition): PlanarSegment => ({ start, end });

describe('closestPair', () => {
  const vertical = segment([16, -4], [16, 28]);
  const horizontal = segment([0, 10], [10, 10]);

  it('projects a free end onto the opposite edge and preserves input order', () => {
    expect(closestPair([horizontal], [vertical])).toEqual(segment([10, 10], [16, 10]));
    expect(closestPair([vertical], [horizontal])).toEqual(segment([16, 10], [10, 10]));
  });

  it('clamps projections to both free ends', () => {
    expect(closestPair([horizontal], [segment([13, 15], [13, 11])])).toEqual(
      segment([10, 10], [13, 11])
    );
  });

  it('prefers the first start projection over an earlier end at equal distance', () => {
    const sides = [horizontal, segment([10, 0], [0, 0]), segment([10, 10], [10, 0])];
    expect(closestPair(sides, [vertical])).toEqual(segment([10, 0], [16, 0]));
  });

  it('returns the common point even when the crossing is interior to both edges', () => {
    const diagonal = segment([0, 0], [8, 8]);
    expect(closestPair([diagonal], [vertical, segment([0, 6], [6, 0])])).toEqual(
      segment([3, 3], [3, 3])
    );
  });

  it('returns coincident points for touching, overlapping and collapsed edges', () => {
    for (const edge of [
      segment([5, 10], [5, 12]),
      segment([5, 10], [15, 10]),
      segment([5, 10], [5, 10])
    ]) {
      expect(closestPair([horizontal], [edge])).toEqual(segment([5, 10], [5, 10]));
    }
  });

  it('treats two collapsed edges as points', () => {
    expect(closestPair([segment([1, 2], [1, 2])], [segment([4, 6], [4, 6])])).toEqual(
      segment([1, 2], [4, 6])
    );
  });

  it('needs at least one edge per set', () => {
    expect(closestPair([], [vertical])).toBeUndefined();
    expect(closestPair([horizontal], [])).toBeUndefined();
  });
});
