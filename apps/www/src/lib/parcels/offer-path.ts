import { parcelAreas } from './areas';
import type { ParcelPart } from './schema';

/** На входе проверенный полный код позиции или её алиаса. */
const path = (section: 'buy' | 'map', code: string): string => {
  const part = code.slice(0, 3).toLowerCase() as ParcelPart;
  return `/${section}/${parcelAreas[part]}/${code.slice(4).toLowerCase()}/`;
};

export const offerPath = (code: string): string => path('buy', code);
export const parcelPath = (code: string): string => path('map', code);
