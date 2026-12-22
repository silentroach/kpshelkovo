import type { LngLatBounds, Margin, PixelCoordinates, Projection } from '@yandex/ymaps3-types';

/** Expands the SDK's inner bounds to the canvas edges on a north-up, untilted map. */
export const getFullMapBounds = (
  bounds: LngLatBounds,
  size: PixelCoordinates,
  margin: Margin,
  projection: Projection
): LngLatBounds => {
  const [top, right, bottom, left] = margin;
  const innerWidth = size.x - left - right;
  const innerHeight = size.y - top - bottom;
  if (innerWidth <= 0 || innerHeight <= 0) {
    return bounds;
  }

  const first = projection.toWorldCoordinates(bounds[0]);
  const second = projection.toWorldCoordinates(bounds[1]);
  const west = Math.min(first.x, second.x);
  const east = Math.max(first.x, second.x);
  const south = Math.min(first.y, second.y);
  const north = Math.max(first.y, second.y);
  const worldUnitsPerPixelX = (east - west) / innerWidth;
  const worldUnitsPerPixelY = (north - south) / innerHeight;

  return [
    projection.fromWorldCoordinates({
      x: west - left * worldUnitsPerPixelX,
      y: north + top * worldUnitsPerPixelY
    }),
    projection.fromWorldCoordinates({
      x: east + right * worldUnitsPerPixelX,
      y: south - bottom * worldUnitsPerPixelY
    })
  ];
};
