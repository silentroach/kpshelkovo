import { describe, expect, it, vi } from 'vitest';

import { installHomeHeroScenes, isNewYear, pickHeroScene } from '../hero-scenes';

it('handles later Astro page loads once after repeated installation', () => {
  const document = Object.assign(new EventTarget(), { querySelector: vi.fn() });
  vi.stubGlobal('document', document);
  try {
    installHomeHeroScenes();
    installHomeHeroScenes();
    document.querySelector.mockClear();

    document.dispatchEvent(new Event('astro:page-load'));

    expect(document.querySelector).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('home hero scene choice', () => {
  it.each([
    ['2026-12-30T20:59:59Z', false],
    ['2026-12-30T21:00:00Z', true],
    ['2027-01-01T20:59:59Z', true],
    ['2027-01-01T21:00:00Z', false]
  ])('uses the Moscow New Year window at %s', (instant, expected) => {
    expect(isNewYear(new Date(instant))).toBe(expected);
  });

  it.each([
    [0, -1],
    [0.699999, -1],
    [0.7, 0],
    [0.824999, 0],
    [0.825, 1],
    [0.949999, 1],
    [0.95, 2],
    [0.999999, 2]
  ])('maps a draw of %s to scene index %s', (roll, expected) => {
    expect(pickHeroScene([5, 5, 2], 0.7, roll)).toBe(expected);
  });

  it('shares the animation chance by weight when a third scene is added', () => {
    const rolls = [0.699999, 0.71, 0.81, 0.915, 0.949999, 0.96, 0.999999];
    expect(rolls.map((roll) => pickHeroScene([2, 3, 1], 0.7, roll))).toMatchInlineSnapshot(`
      [
        -1,
        0,
        1,
        1,
        1,
        2,
        2,
      ]
    `);
  });
});
