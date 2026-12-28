import type { Segment } from './frontage-types';
import type { OfferGeometry, OfferPoint } from './offer-geometry-types';

export const mask = { x: -150, y: -110, width: 300, height: 220 };

// Check separation on both frame axes and the segment normal. A diagonal's
// bounding box alone can cover the frame even when the road misses it.
export const intersectsBox = (
  { start: [a, b], end: [c, d] }: Segment,
  x: number,
  y: number,
  rx: number,
  ry: number
) => {
  const dx = c - a;
  const dy = d - b;
  return (
    Math.abs(x - (a + c) / 2) <= rx + Math.abs(dx) / 2 &&
    Math.abs(y - (b + d) / 2) <= ry + Math.abs(dy) / 2 &&
    Math.abs((x - a) * dy - (y - b) * dx) <= rx * Math.abs(dy) + ry * Math.abs(dx)
  );
};

export const bounds = (points: readonly OfferPoint[]) => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const bottom = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - bottom;
  return { x: left + width / 2, y: bottom + height / 2, width, height };
};

export const schemeFrame = (rings: OfferGeometry['rings']) => {
  const { x, y, width, height } = bounds(rings.flat());
  // Keep nearby roads in the frame even on small plots.
  const scale = Math.min(194 / width, 124 / height, 280 / (width + 20), 200 / (height + 20));
  return { x, y, scale };
};
