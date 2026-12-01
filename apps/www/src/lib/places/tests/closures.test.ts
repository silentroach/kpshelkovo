import { describe, expect, it } from 'vitest';

import { getPlaceClosureBoundaries, getPlaceClosurePhase } from '../closures';
import type { PlaceClosure } from '../types';

const startIso = '2026-12-08T10:00:00+03:00';
const endIso = '2026-12-08T14:00:00+03:00';
const start = Date.parse(startIso);
const end = Date.parse(endIso);
const closure: PlaceClosure = { start, end, startIso, endIso };
const dayMs = 86_400_000;

describe('getPlaceClosurePhase', () => {
  it.each([
    [start - 1, 'upcoming'],
    [start, 'active'],
    [end - 1, 'active'],
    [end, 'ended']
  ])('at %i returns %s', (nowMs, expectedPhase) => {
    expect(getPlaceClosurePhase(closure, nowMs)).toBe(expectedPhase);
  });

  it('keeps a closure without an announced end active', () => {
    expect(getPlaceClosurePhase({ start, startIso }, start + 30 * dayMs)).toBe('active');
  });
});

describe('getPlaceClosureBoundaries', () => {
  it.each([
    [start - dayMs - 1, {}],
    [start - dayMs, { start }],
    [end - dayMs, { start, end }],
    [start, { end }],
    [end, {}]
  ])('includes only transitions within 24 hours after %i', (buildMs, expectedBoundaries) => {
    expect(getPlaceClosureBoundaries(closure, buildMs)).toEqual(expectedBoundaries);
  });

  it('includes only the periods that change during overlapping closures', () => {
    const ongoing = { start: start - 1, startIso };
    expect([ongoing, closure].map((period) => getPlaceClosureBoundaries(period, start))).toEqual([
      {},
      { end }
    ]);
  });
});
