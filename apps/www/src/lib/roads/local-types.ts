import type { EditorialPosition } from '@/lib/geometry/editorial-types';

export interface LocalRoadEdge {
  readonly kind: 'edge';
  readonly nodes: readonly [number, number];
  readonly position: EditorialPosition;
}

export type LocalRoadPoint =
  | LocalRoadEdge
  | { readonly kind: 'junction'; readonly id: string; readonly position: EditorialPosition }
  | { readonly kind: 'osm'; readonly nodeId: number }
  | { readonly kind: 'coordinate'; readonly position: EditorialPosition };

export type LocalRoad = {
  readonly id: string;
  readonly points: readonly LocalRoadPoint[];
};
