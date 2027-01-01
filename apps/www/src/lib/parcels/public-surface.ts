import { formatArea } from '@shelkovo/data/areas';

import type { PublicSurfaceSlice } from '@/lib/public-surface/types';

import { parcelAreas } from './areas';
import { PARCEL_PARTS } from './schema';

export const buyPath = '/buy';
export const areaCatalogs = PARCEL_PARTS.map((part) => {
  const area = parcelAreas[part];
  return { part, area, name: formatArea(area), path: `${buyPath}/${area}` };
});

export const buyPublicSurfaceSlice = {
  owner: {
    id: 'buy',
    label: 'Участки в продаже',
    entryPath: buyPath
  },
  surfaces: [
    {
      id: 'buy:index',
      label: 'Участки в продаже',
      path: buyPath,
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['section-entry'],
      acceptsNegotiation: 'not-negotiated'
    },
    {
      id: 'buy:offer',
      label: 'Карточка участка',
      routePattern: `${buyPath}/:area/:number`,
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['detail-page'],
      acceptsNegotiation: 'not-negotiated'
    },
    {
      id: 'buy:offer-preview',
      label: 'Схема участка для превью ссылки',
      routePattern: `${buyPath}/:area/:number/og.png`,
      mediaType: 'image/png',
      cacheClass: 'static',
      discoveryRoles: [],
      acceptsNegotiation: 'not-negotiated'
    },
    ...areaCatalogs.map(
      ({ area, name, path }) =>
        ({
          id: `buy:${area}`,
          label: `Участки в продаже: ${name}`,
          path,
          mediaType: 'text/html',
          cacheClass: 'html',
          discoveryRoles: ['detail-page'],
          acceptsNegotiation: 'not-negotiated'
        }) as const
    )
  ]
} satisfies PublicSurfaceSlice;
