import type { Projection } from '@yandex/ymaps3-types';
import { expect, it } from 'vitest';

import { getFullMapBounds } from '@/components/places/parcel-viewport';

it('includes the four margin strips up to the exact canvas edges', () => {
  const projection: Projection = {
    toWorldCoordinates: ([lng, lat]) => ({ x: lng / 64, y: lat ** 2 / 64 }),
    fromWorldCoordinates: ({ x, y }) => [x * 64, Math.sqrt(y * 64)]
  };
  const bounds = getFullMapBounds(
    [
      [20, 4],
      [10, 2]
    ],
    { x: 160, y: 240 },
    [90, 40, 30, 20],
    projection
  );

  expect(bounds).toEqual([
    [8, 5],
    [24, 1]
  ]);
});
