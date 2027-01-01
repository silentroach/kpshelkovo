import { comparePublicSurfaceSlice } from '@/compare/lib/public-surface';
import { contactsPublicSurfaceSlice } from '@/lib/contacts/public-surface';
import { eventsPublicSurfaceSlice } from '@/lib/events/public-surface';
import { inventoryPublicSurfaceSlice } from '@/lib/inventory/public-surface';
import { kbPublicSurfaceSlice } from '@/lib/kb/public-surface';
import { meetingsPublicSurfaceSlice } from '@/lib/meetings/public-surface';
import { newsPublicSurfaceSlice } from '@/lib/news/public-surface';
import { buyPublicSurfaceSlice } from '@/lib/parcels/public-surface';
import { peoplePublicSurfaceSlice } from '@/lib/people/public-surface';
import { placesPublicSurfaceSlice } from '@/lib/places/public-surface';
import { reglamentPublicSurfaceSlice } from '@/lib/reglament/public-surface';
import { reviewsPublicSurfaceSlice } from '@/lib/reviews/public-surface';
import { rootPublicSurfaceSlice } from '@/lib/root-public-surface';
import { siteLlmsPath } from '@/lib/root-routes';
import { statusPublicSurfaceSlice } from '@/lib/status/public-surface';
import { storiesPublicSurfaceSlice } from '@/lib/stories/public-surface';
import { tariffPublicSurfaceSlice } from '@/lib/tariff-public-surface';

import type {
  PublicSurface,
  PublicSurfaceId,
  PublicSurfaceLinksetItem,
  PublicSurfaceOwner,
  PublicSurfaceOwnerId,
  PublicSurfaceRegistry,
  PublicSurfaceSlice
} from './types';

const absoluteUrl = (root: string, path: string): string =>
  new URL(path.replace(/^\//, ''), `${root.replace(/\/$/, '')}/`).toString();

export const surfaceHref = (root: string, surface: PublicSurface): string =>
  surface.path === undefined ? surface.routePattern : absoluteUrl(root, surface.path);

export const surfaceToLinksetItem = (
  root: string,
  surface: PublicSurface
): PublicSurfaceLinksetItem => ({
  href: surfaceHref(root, surface),
  type: surface.mediaType,
  rel: surface.linkRelations?.length ? surface.linkRelations.map((link) => link.rel) : undefined,
  title: surface.label || undefined
});

const assertUniqueRegistryIds = (slices: readonly PublicSurfaceSlice[]): void => {
  const ownerIds = new Set<PublicSurfaceOwnerId>();

  for (const slice of slices) {
    if (ownerIds.has(slice.owner.id)) {
      throw new Error(`duplicate public surface owner id "${slice.owner.id}"`);
    }
    ownerIds.add(slice.owner.id);
  }

  const surfaceIds = new Set<PublicSurfaceId>();

  for (const slice of slices) {
    for (const surface of slice.surfaces) {
      if (surfaceIds.has(surface.id)) {
        throw new Error(`duplicate public surface id "${surface.id}"`);
      }
      surfaceIds.add(surface.id);
    }
  }
};

export const createPublicSurfaceRegistry = (
  slices: readonly PublicSurfaceSlice[]
): PublicSurfaceRegistry => {
  assertUniqueRegistryIds(slices);

  const sections = slices.map((slice) => slice.owner);
  const surfaces = slices.flatMap((slice) => slice.surfaces);
  const ownerBySurfaceId = new Map<PublicSurfaceId, PublicSurfaceOwner>(
    slices.flatMap((slice) => slice.surfaces.map((surface) => [surface.id, slice.owner] as const))
  );
  const surfacesByOwnerId = new Map<PublicSurfaceOwnerId, readonly PublicSurface[]>(
    slices.map((slice) => [slice.owner.id, slice.surfaces] as const)
  );

  return {
    sections,
    surfaces,
    slices,
    surfaceOwner: (surfaceId) => ownerBySurfaceId.get(surfaceId),
    surfacesByOwner: (ownerId) => surfacesByOwnerId.get(ownerId) ?? []
  };
};

export const publicSurfaceRegistry = createPublicSurfaceRegistry([
  rootPublicSurfaceSlice,
  contactsPublicSurfaceSlice,
  inventoryPublicSurfaceSlice,
  kbPublicSurfaceSlice,
  newsPublicSurfaceSlice,
  storiesPublicSurfaceSlice,
  eventsPublicSurfaceSlice,
  statusPublicSurfaceSlice,
  meetingsPublicSurfaceSlice,
  peoplePublicSurfaceSlice,
  placesPublicSurfaceSlice,
  buyPublicSurfaceSlice,
  reviewsPublicSurfaceSlice,
  tariffPublicSurfaceSlice,
  reglamentPublicSurfaceSlice,
  comparePublicSurfaceSlice
]);

const llmsPaths = publicSurfaceRegistry.surfaces
  .flatMap((surface) =>
    surface.discoveryRoles.includes('llms') && surface.path ? [surface.path] : []
  )
  .sort((a, b) => b.length - a.length);

export const llmsPathForPage = (pathname: string): string =>
  llmsPaths.find((path) => `${pathname}/`.startsWith(path.slice(0, -'llms.txt'.length))) ??
  siteLlmsPath();

export { comparePublicSurfaceSlice } from '@/compare/lib/public-surface';
export { contactsPublicSurfaceSlice } from '@/lib/contacts/public-surface';
export { inventoryPublicSurfaceSlice } from '@/lib/inventory/public-surface';
export { eventsPublicSurfaceSlice } from '@/lib/events/public-surface';
export { kbPublicSurfaceSlice } from '@/lib/kb/public-surface';
export { meetingsPublicSurfaceSlice } from '@/lib/meetings/public-surface';
export { newsPublicSurfaceSlice } from '@/lib/news/public-surface';
export { peoplePublicSurfaceSlice } from '@/lib/people/public-surface';
export { placesPublicSurfaceSlice } from '@/lib/places/public-surface';
export { reglamentPublicSurfaceSlice } from '@/lib/reglament/public-surface';
export { reviewsPublicSurfaceSlice } from '@/lib/reviews/public-surface';
export { rootPublicSurfaceSlice } from '@/lib/root-public-surface';
export { statusPublicSurfaceSlice } from '@/lib/status/public-surface';
export { storiesPublicSurfaceSlice } from '@/lib/stories/public-surface';
export { tariffPublicSurfaceSlice } from '@/lib/tariff-public-surface';

export type {
  PublicSurface,
  PublicSurfaceAcceptNegotiation,
  PublicSurfaceCacheClass,
  PublicSurfaceCatalogRole,
  PublicSurfaceDiscoveryRole,
  PublicSurfaceId,
  PublicSurfaceLinkRelation,
  PublicSurfaceLinksetItem,
  PublicSurfaceOwner,
  PublicSurfaceOwnerId,
  PublicSurfaceRegistry,
  PublicSurfaceSlice
} from './types';
