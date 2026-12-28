import { offerPath, parcelPath } from '@/lib/parcels/offer-path';

import type { ParcelMapItem } from './parcel-layer-types';

const areaFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export const formatParcelArea = (area: number): string =>
  `${areaFormatter.format(area / 100)} сот.`;

export const hasOffer = (item: ParcelMapItem): boolean =>
  Boolean(item.listing) || item.status === 'available' || item.status === 'reserved';

export const parcelCardPath = (item: ParcelMapItem): string =>
  hasOffer(item) ? offerPath(item.code) : parcelPath(item.code);
