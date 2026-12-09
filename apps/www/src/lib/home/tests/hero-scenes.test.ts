import { describe, expect, it, vi } from 'vitest';

import { installHomeHeroScenes, pickHeroScene } from '../hero-scenes';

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
