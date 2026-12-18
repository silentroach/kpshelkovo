import type { LngLatBounds } from '@yandex/ymaps3-types';
import type { Snippet } from 'svelte';

import type { PlaceMarkerClosure } from '@/lib/places/place-marker-types';

import type { PlaceMapLayer, PlaceMarker, PlaceStatus } from './schema';
import type { PlaceCoordinates, PlaceGeometry, PlaceOpeningHours } from './types';

export interface PlaceMapLayerOptions {
  readonly fit?: boolean;
}

export interface PlaceMapItem {
  readonly slug: string;
  readonly mapLayer?: PlaceMapLayer;
  readonly name: string;
  readonly marker?: PlaceMarker;
  readonly status: PlaceStatus;
  readonly availability?: 'closed';
  readonly closure?: PlaceMarkerClosure;
  readonly statusLabel?: string;
  readonly coordinates: PlaceCoordinates;
  readonly geometry?: PlaceGeometry;
  readonly showGeometryByDefault?: boolean;
  readonly openingHours?: PlaceOpeningHours;
  readonly url: string;
}

export interface PlaceMapFallback {
  readonly name: string;
  readonly url: string;
}

export interface PlaceMapProps {
  readonly dataUrl?: string;
  readonly fallbackPlace?: PlaceMapFallback;
  readonly initialBounds?: LngLatBounds;
  readonly places?: readonly PlaceMapItem[];
  readonly forest?: Snippet;
  readonly village?: Snippet;
  readonly park?: Snippet;
  readonly river?: Snippet;
}
