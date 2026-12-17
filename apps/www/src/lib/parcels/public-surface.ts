import type { PublicSurfaceSlice } from '@/lib/public-surface/types';

export const buyPath = '/buy/';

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
    }
  ]
} satisfies PublicSurfaceSlice;
