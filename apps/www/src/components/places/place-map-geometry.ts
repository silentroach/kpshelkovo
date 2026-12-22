import type { Feature } from '@yandex/ymaps3-clusterer';
import type {
  LngLat,
  LngLatBounds,
  YMapFeature,
  YMapLocationRequest,
  YMapMarker
} from '@yandex/ymaps3-types';

import { createEditorialMapObjects, getEditorialMapBounds } from '@/components/maps/editorial-map';
import type { EditorialPublicGeometry } from '@/lib/geometry/editorial-public-schema';
import type { EditorialFeatureCollection } from '@/lib/geometry/editorial-types';
import type { PlaceMapItem } from '@/lib/places/map-types';
import { PLACE_MAP_BOUNDS, type PlaceMarker } from '@/lib/places/schema';

import type { ParcelMapItem } from './parcel-layer-types';

export const createPlaceGeometryObjects = (
  maps: typeof ymaps3,
  geometry: EditorialFeatureCollection,
  marker?: PlaceMarker,
  setColor?: string
): (YMapFeature | YMapMarker)[] => {
  if (setColor === undefined) {
    // Yandex draws the first stroke on top, leaving two 1.25 px tracks.
    const tracks =
      marker === 'skis'
        ? [
            { color: '#ffffff', width: 2 },
            { color: '#cf605b', width: 4.5 }
          ]
        : undefined;
    return createEditorialMapObjects(maps, geometry, tracks);
  }

  return createEditorialMapObjects(maps, {
    type: 'FeatureCollection',
    features: geometry.features.map((feature) => ({
      ...feature,
      markerColor: setColor,
      stroke: setColor,
      strokeWidth: 3,
      strokeOpacity: 1,
      fill: setColor,
      fillOpacity: 0.22
    }))
  });
};

export const getSelectionSetBounds = (
  parcels: readonly ParcelMapItem[],
  places: readonly PlaceMapItem[],
  geometry?: EditorialFeatureCollection
): LngLatBounds | undefined =>
  getEditorialMapBounds(
    {
      type: 'FeatureCollection',
      features: [
        ...parcels.map((parcel) => ({ type: 'Feature' as const, geometry: parcel.geometry })),
        ...places.flatMap((place) => place.geometry?.features ?? []),
        ...(geometry?.features ?? [])
      ]
    },
    places.map((place) => [place.coordinates.lng, place.coordinates.lat])
  );

const SETTLEMENT_BOUNDS: LngLatBounds = [
  [PLACE_MAP_BOUNDS.minLng, PLACE_MAP_BOUNDS.minLat],
  [PLACE_MAP_BOUNDS.maxLng, PLACE_MAP_BOUNDS.maxLat]
];
const BOUNDS_PADDING_RATIO = 0.3;
const INITIAL_MAP_ZOOM = 15;
const MARKER_MIN_SCALE = 20 / 32;
const MARKER_MIN_ZOOM = 13.5;
const MARKER_MAX_ZOOM = 16;
const MARKER_CLOSEUP_MAX_ZOOM = 18;
const MARKER_CLOSEUP_MAX_SCALE = 1.3;

const roundCoordinate = (value: number): number => Number(value.toFixed(6));

export const getPaddedBounds = (coordinates: readonly LngLat[]): LngLatBounds => {
  if (coordinates.length === 0) {
    return SETTLEMENT_BOUNDS;
  }

  const longitudes = coordinates.map(([lng]) => lng);
  const latitudes = coordinates.map(([, lat]) => lat);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const lngPadding = (maxLng - minLng) * BOUNDS_PADDING_RATIO || 0.001;
  const latPadding = (maxLat - minLat) * BOUNDS_PADDING_RATIO || 0.001;

  return [
    [
      roundCoordinate(Math.max(-180, minLng - lngPadding)),
      roundCoordinate(Math.max(-90, minLat - latPadding))
    ],
    [
      roundCoordinate(Math.min(180, maxLng + lngPadding)),
      roundCoordinate(Math.min(90, maxLat + latPadding))
    ]
  ];
};

export const getPlaceBounds = (
  places: readonly Pick<PlaceMapItem, 'coordinates'>[]
): LngLatBounds =>
  getPaddedBounds(places.map((place): LngLat => [place.coordinates.lng, place.coordinates.lat]));

export const getInitialPlaceLocation = (bounds: LngLatBounds): YMapLocationRequest => ({
  center: [
    roundCoordinate((bounds[0][0] + bounds[1][0]) / 2),
    roundCoordinate((bounds[0][1] + bounds[1][1]) / 2)
  ],
  zoom: INITIAL_MAP_ZOOM,
  duration: 0
});

export const getMarkerScale = (zoom: number): number => {
  if (zoom > MARKER_MAX_ZOOM) {
    const closeupProgress = Math.min(
      1,
      (zoom - MARKER_MAX_ZOOM) / (MARKER_CLOSEUP_MAX_ZOOM - MARKER_MAX_ZOOM)
    );

    return 1 + (MARKER_CLOSEUP_MAX_SCALE - 1) * closeupProgress;
  }

  const progress = Math.min(
    1,
    Math.max(0, (zoom - MARKER_MIN_ZOOM) / (MARKER_MAX_ZOOM - MARKER_MIN_ZOOM))
  );

  return MARKER_MIN_SCALE + (1 - MARKER_MIN_SCALE) * progress;
};

/** The public collection already contains prepared coordinates; only property names change here. */
export const fromPublicEditorialGeometry = (
  collection: EditorialPublicGeometry
): EditorialFeatureCollection => ({
  type: 'FeatureCollection',
  metadata: collection.metadata,
  features: collection.features.map((feature) => ({
    type: 'Feature',
    id: feature.id,
    geometry: feature.geometry,
    description: feature.properties.description,
    iconCaption: feature.properties.iconCaption,
    captionOnly: feature.properties.captionOnly,
    captionPosition: feature.properties.captionPosition,
    iconContent: feature.properties.iconContent,
    markerColor: feature.properties['marker-color'],
    stroke: feature.properties.stroke,
    strokeWidth: feature.properties['stroke-width'],
    strokeOpacity: feature.properties['stroke-opacity'],
    strokeDasharray: feature.properties['stroke-dasharray'],
    fill: feature.properties.fill,
    fillOpacity: feature.properties['fill-opacity'],
    precision: feature.properties.precision
  }))
});

export const createMapFeatures = (places: readonly PlaceMapItem[]): Feature[] =>
  places.map((place) => ({
    type: 'Feature',
    id: place.slug,
    geometry: {
      type: 'Point',
      coordinates: [place.coordinates.lng, place.coordinates.lat]
    }
  }));
