import type { Feature } from '@yandex/ymaps3-clusterer';
import type { YMap } from '@yandex/ymaps3-types';

import type { PlaceMapItem } from '@/lib/places/map-types';

interface ClusterOptions {
  readonly maps: typeof ymaps3;
  readonly clusterer: typeof import('@yandex/ymaps3-clusterer');
  readonly mapContainer: HTMLElement;
  readonly signal: AbortSignal;
  readonly maxZoom: number;
  readonly zoomToCluster: (features: readonly Feature[]) => void;
}

export interface PlaceMarkerOptions extends ClusterOptions {
  readonly map: YMap;
  readonly places: readonly PlaceMapItem[];
  readonly isPlaceVisible: (place: PlaceMapItem) => boolean;
  readonly clearSelectedParcel: () => void;
}

export interface PlaceClusterOptions extends ClusterOptions {
  readonly features: Feature[];
  readonly getMarker: (slug: string) => HTMLAnchorElement | undefined;
  readonly onVisibleMarkers: (slugs: ReadonlySet<string>) => void;
}
