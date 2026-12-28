import type { Area } from '@shelkovo/data/areas';

import type { ParcelPart } from './schema';

export const parcelAreas = {
  shr: 'river',
  shv: 'village',
  shf: 'forest',
  shp: 'park'
} as const satisfies Readonly<Record<ParcelPart, Area>>;
