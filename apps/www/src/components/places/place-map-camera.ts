import type { LngLatBounds } from '@yandex/ymaps3-types';

import { PARCEL_PARTS, type ParcelPart } from '@/lib/parcels/schema';
import { PLACE_MAP_LAYER_OPTIONS } from '@/lib/places/map-layers';
import { PLACE_MAP_LAYERS, type PlaceMapLayer } from '@/lib/places/schema';

import type { getInitialMapRequest } from './place-map-url';

const isPlaceLayer = (target: string): target is PlaceMapLayer =>
  PLACE_MAP_LAYERS.some((layer) => layer === target);

export function createMapCamera(
  request: ReturnType<typeof getInitialMapRequest>,
  hasDirectTarget: () => boolean
) {
  const { layers, setId, parcelCode, highlight, hasTargetParam } = request;
  // A failed direct link must not fall back to framing the set or layer.
  let initialFit: ParcelPart | 'set' | undefined =
    setId && !parcelCode && !highlight
      ? 'set'
      : layers.length === 1 && !hasTargetParam
        ? PARCEL_PARTS.find((part) => part === layers[0])
        : undefined;
  let preserveView = Boolean(setId);
  const layerFits = new Set<PlaceMapLayer>();
  const canFitLayer = (layer: PlaceMapLayer): boolean =>
    Boolean(PLACE_MAP_LAYER_OPTIONS[layer]?.fit && !hasDirectTarget());

  const cancelInitialFit = (): void => {
    initialFit = undefined;
  };

  const toggleLayer = (layer: ParcelPart | PlaceMapLayer, enabled: boolean): void => {
    // Enabling a missing part can complete a set after a failed request.
    if (!enabled || initialFit !== 'set') {
      cancelInitialFit();
    }
    if (isPlaceLayer(layer)) {
      if (enabled && canFitLayer(layer)) {
        layerFits.add(layer);
      } else {
        layerFits.delete(layer);
      }
    }
  };

  const fitWhenReady = (
    target: ParcelPart | PlaceMapLayer | 'set',
    getBounds: () => LngLatBounds | undefined
  ): LngLatBounds | undefined => {
    if (isPlaceLayer(target)) {
      if (!layerFits.delete(target) || !canFitLayer(target)) {
        return;
      }
    } else if (initialFit !== target) {
      return;
    }

    const bounds = getBounds();
    if (target === 'set' && !bounds) {
      return;
    }
    if (target === initialFit) {
      cancelInitialFit();
    }
    if (bounds) {
      preserveView = true;
    }
    return bounds;
  };

  return {
    useFixedInitialZoom: !layers.length && !hasTargetParam,
    cancelInitialFit,
    toggleLayer,
    fitWhenReady,
    cancelLayerFit: (layer: PlaceMapLayer) => layerFits.delete(layer),
    parcelFocused: () => {
      preserveView = true;
    },
    shouldRefitOnResize: (parcelSelected: boolean) => !preserveView && !parcelSelected
  };
}
