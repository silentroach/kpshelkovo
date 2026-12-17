<script lang="ts">
  import { pluralize } from '@shelkovo/format';
  import type { Feature } from '@yandex/ymaps3-clusterer';
  import { onMount, tick } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap } from 'svelte/reactivity';

  import { createEditorialMapObjects } from '@/components/maps/editorial-map';
  import type { EditorialFeatureCollection } from '@/lib/geometry/editorial-types';
  import type { MapSelectionSetPublicDto } from '@/lib/map-selection-sets/public-types';
  import type { ParcelDetailsPublicDto } from '@/lib/parcels/details-public-schema';
  import {
    getUrlWithParcel,
    getUrlWithoutParcel,
    PARCEL_QUERY_PARAM
  } from '@/lib/parcels/parcel-url';
  import { PARCEL_CODE, type ParcelPart } from '@/lib/parcels/schema';
  import type {
    PlaceMapBasePayloadDto,
    PlaceMapLayerItemDto,
    PlaceMapLayerPayloadDto
  } from '@/lib/places/map-layer-dto';
  import { isPlaceLayerVisible, PLACE_MAP_LAYER_OPTIONS } from '@/lib/places/map-layers';
  import type { PlaceMapItem, PlaceMapProps } from '@/lib/places/map-types';
  import { getPlaceMarkerState } from '@/lib/places/place-marker-state';
  import { placeUrl } from '@/lib/places/routes';
  import { PLACE_MAP_LAYERS, type PlaceMapLayer } from '@/lib/places/schema';
  import { OSM_SOURCE } from '@/lib/roads/osm';
  import { withBase } from '@/lib/site';
  import { createOpenMapsControl } from '@/lib/yandex-maps/open-maps-control';
  import {
    installYandexMapsRuntimeHeadPersistence,
    loadYandexMaps,
    waitForStableLayout
  } from '@/lib/yandex-maps/runtime';

  import { PLACE_MARKER_IMAGES } from './marker-images';

  import './place-marker-badge.css';
  import type { ParcelLayer, ParcelMapItem, ParcelMapPayload } from './parcel-layer-types';
  import type { LoadedPlaceMapLayer, PlaceMapLayerLoad } from './place-map-data-types';
  import {
    createMapFeatures,
    fromPublicEditorialGeometry,
    getInitialPlaceLocation,
    getMarkerScale,
    getPaddedBounds,
    getPlaceBounds
  } from './place-map-geometry';
  import { getSelectionSetBounds } from './place-map-geometry';
  import {
    getInitialMapLayers,
    getUrlWithoutPlaceHighlight,
    getUrlWithoutSelectionSet,
    PLACE_HIGHLIGHT_QUERY_PARAM,
    SELECTION_SET_QUERY_PARAM
  } from './place-map-url';

  let {
    dataUrl = '',
    fallbackPlace,
    initialBounds,
    places = [],
    forest,
    village,
    park,
    river
  }: PlaceMapProps = $props();

  const VIEW_MARGIN: ymaps3.Margin = [112, 80, 32, 80];
  const MOBILE_VIEW_MARGIN: ymaps3.Margin = [112, 32, 32, 32];
  const CLUSTER_GRID_SIZE = 48;
  const CLUSTER_ZOOM_DURATION_MS = 220;
  const HIGHLIGHT_DURATION_MS = 5_000;
  const MARKER_MAX_ZOOM = 16;
  const PLACE_FOCUS_ZOOM = MARKER_MAX_ZOOM;
  const PARCEL_PARTS: readonly ParcelPart[] = ['shf', 'shv', 'shp', 'shr'];
  const PARCEL_PART_NAMES: Readonly<Record<ParcelPart, string>> = {
    shf: 'Форест',
    shv: 'Вилладж',
    shp: 'Парк',
    shr: 'Ривер'
  };
  const ROAD_SURFACES = [
    {
      key: 'gravel' as const,
      label: 'Щебень',
      stroke: { width: 2, color: '#b27a35', dash: [5, 3] }
    },
    { key: 'asphalt' as const, label: 'Асфальт', stroke: { width: 2.25, color: '#7b858e' } }
  ];
  const areaFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const priceFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  const toPlaceMapItem = (place: PlaceMapLayerItemDto): PlaceMapItem => ({
    slug: place.slug,
    mapLayer: place.mapLayer,
    name: place.name,
    marker: place.marker,
    status: place.status,
    availability: place.availability,
    closure: place.closure,
    statusLabel: place.status_label,
    coordinates: { lng: place.coordinates[0], lat: place.coordinates[1] },
    geometry: place.geometry ? fromPublicEditorialGeometry(place.geometry) : undefined,
    openingHours: place.opening_hours
      ? {
          description: place.opening_hours.description,
          periods: place.opening_hours.periods.map((period) => ({
            days: period.days,
            opensAt: period.opens_at,
            closesAt: period.closes_at
          }))
        }
      : undefined,
    url: placeUrl(place.slug)
  });
  const fetchMapData = async (url: string): Promise<unknown> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Не удалось загрузить данные карты');
    return response.json();
  };
  let useFixedInitialZoom = false;
  const getCurrentPlaceLocation = (): ymaps3.YMapLocationRequest => {
    const bounds =
      initialBounds ?? getPlaceBounds(places.filter((place) => isPlaceLayerVisible(place)));
    return useFixedInitialZoom ? getInitialPlaceLocation(bounds) : { bounds, duration: 0 };
  };
  const getMapZoomDuration = (): number =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : CLUSTER_ZOOM_DURATION_MS;
  let cameraMargin = VIEW_MARGIN;
  const updateCameraMargin = (): ymaps3.Margin => {
    cameraMargin = window.matchMedia?.('(max-width: 40rem)').matches
      ? MOBILE_VIEW_MARGIN
      : VIEW_MARGIN;
    return cameraMargin;
  };
  const removeHighlightQuery = (expectedSlug?: string): void => {
    const url = getUrlWithoutPlaceHighlight(window.location.href, expectedSlug);

    if (!url) return;

    window.history.replaceState(window.history.state, '', url);
  };

  let mapContainer: HTMLDivElement | undefined = $state(undefined);
  let map: ymaps3.YMap | undefined;
  let mapClusterer: ymaps3.YMapEntity<unknown> | undefined;
  let mapListener: ymaps3.YMapListener | undefined;
  const mapEditorialObjects = new Map<
    string,
    readonly (ymaps3.YMapFeature | ymaps3.YMapMarker)[]
  >();
  let setGeometryObjects: (ymaps3.YMapFeature | ymaps3.YMapMarker)[] = [];
  let markerContents: Array<readonly [PlaceMapItem, HTMLAnchorElement]> = [];
  let markerHoursTimer: number | undefined;
  let markerClosureTimer: number | undefined;
  const markerHoveredGeometry = new Set<string>();
  const focusedGeometry = new Set<string>();
  const highlightedGeometry = new Set<string>();
  const setPlaces = new Set<string>();
  const setMarkers = new Map<string, ymaps3.YMapMarker>();
  const visibleGeometry = new Set<string>();
  const markerEvents = new AbortController();
  let pendingClusterFocusId: Feature['id'] | undefined;
  let pendingClusterSource: HTMLButtonElement | undefined;
  let clusterFocusObserver: MutationObserver | undefined;
  let clusterFocusFrame: number | undefined;
  let clusterFocusMarkerRendered = false;
  let clusterFocusClusterRendered = false;
  let mapReady = $state(false);
  let error: string | undefined = $state(undefined);
  let selectedParts = $state<ParcelPart[]>([]);
  let hasParcelParts = $derived(selectedParts.length > 0);
  let schemeLayer = $state.raw<ymaps3.YMapDefaultSchemeLayer>();
  $effect(() => {
    schemeLayer?.update({
      customization: hasParcelParts
        ? [{ tags: { any: ['address', 'poi'] }, elements: 'label', stylers: { visibility: 'off' } }]
        : []
    });
  });
  let enabledPlaceLayers = $state<readonly PlaceMapLayer[]>([]);
  const roadFeatures = new SvelteMap<PlaceMapLayer, readonly ymaps3.YMapFeature[]>();
  let roadsShown = $derived(roadFeatures.size > 0);
  const syncRoads = (layer: PlaceMapLayer, roads?: LoadedPlaceMapLayer['roads']): void => {
    const currentMap = map;
    if (!currentMap) return;
    const existing = roadFeatures.get(layer);
    if (!roads) {
      if (!existing) return;
      for (const feature of existing) currentMap.removeChild(feature);
      roadFeatures.delete(layer);
      return;
    }
    if (existing) return;

    const features: ymaps3.YMapFeature[] = [];
    for (const { key, stroke } of ROAD_SURFACES) {
      const lines = roads[key];
      if (!lines.length) continue;
      const feature = new window.ymaps3.YMapFeature({
        id: `shelkovo-osm-roads-${layer}-${key}`,
        geometry: { type: 'MultiLineString', coordinates: lines },
        style: {
          interactive: false,
          zIndex: -2,
          stroke: [stroke]
        }
      });
      currentMap.addChild(feature);
      features.push(feature);
    }
    if (features.length) roadFeatures.set(layer, features);
  };
  let togglePlaceLayer = $state<(layer: PlaceMapLayer, checked: boolean) => void>(() => {});
  const isPlaceVisible = (place: PlaceMapItem): boolean =>
    isPlaceLayerVisible(place, enabledPlaceLayers);
  let failedParts = $state<ParcelPart[]>([]);
  let allParcelsSelected = $derived(selectedParts.length === PARCEL_PARTS.length);
  let someParcelsSelected = $derived(selectedParts.length > 0 && !allParcelsSelected);
  let layersOpen = $state(false);
  let layersControl: HTMLDivElement | undefined = $state(undefined);
  let layersButton: HTMLButtonElement | undefined = $state(undefined);
  let mapRoot: HTMLDivElement | undefined;
  let popupElement: HTMLDivElement | undefined = $state(undefined);
  let popupClose: HTMLButtonElement | undefined = $state(undefined);
  const hasOffer = (item: ParcelMapItem): boolean =>
    Boolean(item.listing) || item.status === 'available' || item.status === 'reserved';
  let selectedParcel: ParcelMapItem | undefined = $state.raw(undefined);
  let selectedDetails: ParcelDetailsPublicDto | undefined = $state.raw(undefined);
  let detailsLoading = $state(false);
  let detailsError = $state(false);
  let popupPosition:
    | {
        readonly x: number;
        readonly y: number;
        readonly arrowX: number;
        readonly arrow?: 'up' | 'down';
      }
    | undefined = $state(undefined);
  let retryDetails = $state<() => void>(() => {});
  let closeParcel = $state<(restoreFocus?: boolean) => void>(() => {});
  let clearSelectedParcel: (() => void) | undefined;
  let toggleParcelPart: (part: ParcelPart, checked: boolean) => void;
  let toggleAllParcels = $state<() => void>(() => {});
  let errorPlace = $derived(places.find((place) => isPlaceLayerVisible(place)) ?? fallbackPlace);
  let refreshMapLayout: (() => void) | undefined;
  let requestedSet = $state<string | undefined>();
  let setError = $state<string | undefined>();
  let outlineError = $state(false);
  let clearSet = $state<() => void>(() => {});

  const observeCanvasSize: Attachment<HTMLDivElement> = (canvas) => {
    let disposed = false;
    const refresh = (): void => {
      void waitForStableLayout().then(() => {
        if (disposed) return;
        refreshMapLayout?.();
      });
    };
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : undefined;
    observer?.observe(canvas);
    document.addEventListener('astro:page-load', refresh);

    return () => {
      disposed = true;
      observer?.disconnect();
      document.removeEventListener('astro:page-load', refresh);
    };
  };

  const mapBehaviors = (): ymaps3.BehaviorType[] => [
    'drag',
    'scrollZoom',
    'pinchZoom',
    'dblClick',
    'oneFingerZoom'
  ];

  const supportsGeometryHover = (): boolean =>
    window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

  const updateGeometryVisibility = (place: PlaceMapItem): void => {
    const objects = mapEditorialObjects.get(place.slug);
    if (!map || !objects?.length) return;

    const show =
      isPlaceVisible(place) &&
      (markerHoveredGeometry.has(place.slug) ||
        focusedGeometry.has(place.slug) ||
        highlightedGeometry.has(place.slug) ||
        setPlaces.has(place.slug));
    if (show === visibleGeometry.has(place.slug)) return;
    for (const object of objects) {
      if (show) map.addChild(object);
      else map.removeChild(object);
    }
    if (show) visibleGeometry.add(place.slug);
    else visibleGeometry.delete(place.slug);
  };

  const setGeometryState = (place: PlaceMapItem, states: Set<string>, active: boolean): void => {
    if (!mapEditorialObjects.has(place.slug)) return;
    if (active) states.add(place.slug);
    else states.delete(place.slug);
    updateGeometryVisibility(place);
  };

  const updateMarkerContent = (
    place: PlaceMapItem,
    link: HTMLAnchorElement,
    now: Date
  ): boolean => {
    const { closure, closingTime, hasOpeningHours } = getPlaceMarkerState(
      place.openingHours,
      place.availability,
      place.closure,
      now
    );

    const open = hasOpeningHours ? String(Boolean(closingTime)) : undefined;
    if (open !== undefined) {
      if (link.dataset.open !== open) link.dataset.open = open;
    } else if (link.dataset.open !== undefined) {
      delete link.dataset.open;
    }

    const status = place.statusLabel ? `, ${place.statusLabel}` : '';
    let openingStatus = '';

    if (closure === 'temporary') {
      openingStatus = 'Временно закрыто';
    } else if (closure === 'closed') {
      openingStatus = 'Закрыто';
    } else if (hasOpeningHours) {
      openingStatus = closingTime ? `открыто до ${closingTime}` : 'сейчас закрыто';
    }

    const label = `Открыть место «${place.name}»${status}${openingStatus ? `, ${openingStatus}` : ''}`;
    if (link.getAttribute('aria-label') !== label) link.setAttribute('aria-label', label);
    const title =
      place.status === 'underConstruction' && !closure
        ? place.name
        : `${place.name}${status}${openingStatus ? `\n${openingStatus}` : ''}`;
    if (link.title !== title) link.title = title;

    const badgeKind = closure ? 'closed' : hasOpeningHours ? 'hours' : undefined;
    const badge = link.querySelector('.place-marker-badge');
    if (badgeKind) {
      const badgeClass = `place-marker-badge place-marker-badge--${badgeKind}`;
      if (badge) {
        if (badge.className !== badgeClass) badge.className = badgeClass;
      } else {
        const newBadge = document.createElement('span');
        newBadge.className = badgeClass;
        newBadge.setAttribute('aria-hidden', 'true');
        link.firstElementChild?.append(newBadge);
      }
    } else {
      badge?.remove();
    }

    return hasOpeningHours;
  };

  const refreshMarkerContents = (): void => {
    const now = new Date();
    const timestamp = now.getTime();
    let hasOpeningHours = false;
    let nextClosure = Infinity;

    for (const [place, link] of markerContents) {
      if (!isPlaceVisible(place)) continue;
      if (updateMarkerContent(place, link, now)) hasOpeningHours = true;
      const change = place.closure?.changes?.find(({ at }) => at > timestamp);
      if (change) nextClosure = Math.min(nextClosure, change.at);
    }

    if (hasOpeningHours && markerHoursTimer === undefined) {
      markerHoursTimer = window.setInterval(refreshMarkerContents, 60_000);
    } else if (!hasOpeningHours && markerHoursTimer !== undefined) {
      window.clearInterval(markerHoursTimer);
      markerHoursTimer = undefined;
    }

    if (markerClosureTimer !== undefined) window.clearTimeout(markerClosureTimer);
    markerClosureTimer = Number.isFinite(nextClosure)
      ? window.setTimeout(refreshMarkerContents, Math.max(0, nextClosure - Date.now()))
      : undefined;
  };

  const refreshVisibleMarkers = (): void => {
    if (document.visibilityState === 'visible') refreshMarkerContents();
  };

  const createMarkerContent = (place: PlaceMapItem): HTMLAnchorElement => {
    const link = document.createElement('a');
    const visual = document.createElement('span');
    const options = { signal: markerEvents.signal };

    link.className = 'place-map-marker';
    link.href = place.url;
    link.dataset.status = place.status;
    link.addEventListener(
      'click',
      (event) => {
        event.stopPropagation();
        clearSelectedParcel?.();
      },
      options
    );
    link.addEventListener(
      'mouseenter',
      () => {
        if (supportsGeometryHover()) setGeometryState(place, markerHoveredGeometry, true);
      },
      options
    );
    link.addEventListener(
      'mouseleave',
      () => setGeometryState(place, markerHoveredGeometry, false),
      options
    );
    link.addEventListener('focus', () => setGeometryState(place, focusedGeometry, true), options);
    link.addEventListener('blur', () => setGeometryState(place, focusedGeometry, false), options);
    link.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          setGeometryState(place, focusedGeometry, false);
          return;
        }
        if (event.key !== ' ') return;

        event.preventDefault();
        link.click();
      },
      options
    );

    if (place.marker) {
      const markerImage = PLACE_MARKER_IMAGES[place.marker];
      const image = document.createElement('img');

      link.dataset.marker = place.marker;
      visual.className = 'place-map-marker-graphic';
      image.className = 'place-map-marker-image';
      image.src = markerImage.src;
      image.alt = '';
      image.width = markerImage.width;
      image.height = markerImage.height;
      image.draggable = false;
      visual.append(image);
    } else {
      const point = document.createElement('span');

      visual.className = 'place-map-marker-point';
      point.className = 'place-map-marker-point-surface ui-map-marker';
      visual.append(point);
    }

    visual.setAttribute('aria-hidden', 'true');
    link.append(visual);

    return link;
  };

  const updateMarkerScale = (zoom: number): void => {
    mapContainer?.style.setProperty('--place-map-marker-scale', getMarkerScale(zoom).toFixed(3));
  };

  const zoomToCluster = (features: readonly Feature[]): void => {
    map?.update({
      location: {
        bounds: getPaddedBounds(features.map((feature) => feature.geometry.coordinates)),
        duration: getMapZoomDuration(),
        easing: 'ease-in-out'
      },
      margin: updateCameraMargin()
    });
  };

  const focusPlace = (place: PlaceMapItem, duration: number): void => {
    map?.update({
      location: {
        center: [place.coordinates.lng, place.coordinates.lat],
        zoom: PLACE_FOCUS_ZOOM,
        duration,
        easing: 'ease-in-out'
      }
    });
  };

  const cancelClusterFocus = (): void => {
    clusterFocusObserver?.disconnect();
    if (clusterFocusFrame !== undefined) window.cancelAnimationFrame(clusterFocusFrame);
    clusterFocusObserver = undefined;
    clusterFocusFrame = undefined;
    pendingClusterFocusId = undefined;
    pendingClusterSource = undefined;
    clusterFocusMarkerRendered = false;
    clusterFocusClusterRendered = false;
  };

  const restoreClusterFocus = (): void => {
    if (pendingClusterFocusId === undefined || !mapContainer) return;

    // The SDK can remove a focused cluster before inserting its replacement.
    if (document.activeElement === document.body) mapContainer.focus({ preventScroll: true });
    if (
      document.activeElement !== mapContainer &&
      document.activeElement !== pendingClusterSource
    ) {
      cancelClusterFocus();
      return;
    }

    const id = String(pendingClusterFocusId);
    const marker = markerContents.find(([place]) => place.slug === id)?.[1];
    if (clusterFocusMarkerRendered && marker?.isConnected && mapContainer.contains(marker)) {
      cancelClusterFocus();
      marker.focus({ preventScroll: true });
      return;
    }

    if (!clusterFocusClusterRendered) return;
    const clusters = mapContainer.querySelectorAll<HTMLButtonElement>('.place-map-cluster');
    const cluster = Array.from(clusters).find((candidate) =>
      candidate.dataset.placeIds?.split(' ').includes(id)
    );
    if (cluster) {
      // Another render can replace this cluster before the zoom finishes.
      pendingClusterSource = cluster;
      cluster.focus({ preventScroll: true });
    }
  };

  const createClusterContent = (features: readonly Feature[]): HTMLButtonElement => {
    const button = document.createElement('button');
    const label = `${features.length} ${pluralize(features.length, ['место', 'места', 'мест'])} рядом`;

    button.type = 'button';
    button.className = 'place-map-cluster';
    button.dataset.placeIds = features.map(({ id }) => String(id)).join(' ');
    const count = document.createElement('span');
    count.className = 'place-map-cluster__count';
    count.textContent = String(features.length);
    button.append(count);
    button.title = label;
    button.setAttribute('aria-label', `${label}. Приблизить карту`);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      cancelClusterFocus();
      if (event.detail === 0 && document.activeElement === button && features[0] && mapContainer) {
        pendingClusterFocusId = features[0].id;
        pendingClusterSource = button;
        mapContainer.focus({ preventScroll: true });
        clusterFocusObserver = new MutationObserver(restoreClusterFocus);
        clusterFocusObserver.observe(mapContainer, { childList: true, subtree: true });
      }
      zoomToCluster(features);
    });

    return button;
  };

  const fitPlaces = (): void => {
    map?.update?.({
      location: getCurrentPlaceLocation(),
      margin: updateCameraMargin()
    });
  };

  const clearSetGeometry = (): void => {
    for (const object of setGeometryObjects) map?.removeChild(object);
    setGeometryObjects = [];
  };

  const clearMap = (): void => {
    if (markerHoursTimer !== undefined) window.clearInterval(markerHoursTimer);
    if (markerClosureTimer !== undefined) window.clearTimeout(markerClosureTimer);
    markerHoursTimer = undefined;
    markerClosureTimer = undefined;
    markerEvents.abort();
    cancelClusterFocus();
    clearSetGeometry();
    if (map) {
      for (const features of roadFeatures.values()) {
        for (const feature of features) map.removeChild(feature);
      }
      for (const slug of visibleGeometry) {
        for (const object of mapEditorialObjects.get(slug) ?? []) map.removeChild(object);
      }
      if (mapClusterer) map.removeChild(mapClusterer);
      if (mapListener) map.removeChild(mapListener);
      map.destroy();
    }

    mapClusterer = undefined;
    mapListener = undefined;
    roadFeatures.clear();
    mapEditorialObjects.clear();
    markerContents = [];
    setMarkers.clear();
    setPlaces.clear();
    markerHoveredGeometry.clear();
    focusedGeometry.clear();
    highlightedGeometry.clear();
    visibleGeometry.clear();
    mapContainer?.style.removeProperty('--place-map-marker-scale');
    map = undefined;
    schemeLayer = undefined;
    mapReady = false;
  };

  onMount(() => {
    let destroyed = false;
    let setupFailed = false;
    let parcelLayer: ParcelLayer | undefined;
    let popupAnchor: ymaps3.YMapMarker | undefined;
    let anchorElement: HTMLDivElement | undefined;
    let positionFrame: number | undefined;
    let focusSource: HTMLButtonElement | undefined;
    let selectionRevision = 0;
    let focusingDirectLink = false;
    let selectedThisGesture = false;
    let pointerStart: { readonly x: number; readonly y: number } | undefined;
    let pointerMoved = false;
    const initialUrl = new URL(window.location.href);
    const initialLayers = getInitialMapLayers(initialUrl.searchParams);
    const hasDirectTarget =
      initialUrl.searchParams.has(PARCEL_QUERY_PARAM) ||
      initialUrl.searchParams.has(PLACE_HIGHLIGHT_QUERY_PARAM) ||
      initialUrl.searchParams.has(SELECTION_SET_QUERY_PARAM);
    useFixedInitialZoom = initialLayers.length === 0 && !hasDirectTarget;
    let pendingPartFit =
      initialLayers.length === 1 && !hasDirectTarget
        ? PARCEL_PARTS.find((part) => part === initialLayers[0])
        : undefined;
    enabledPlaceLayers = PLACE_MAP_LAYERS.filter((layer) => initialLayers.includes(layer));
    requestedSet = initialUrl.searchParams.get(SELECTION_SET_QUERY_PARAM) || undefined;
    // Even an invalid p/h owns the initial focus; the set never becomes a fallback target.
    const preserveSetCamera = Boolean(requestedSet);
    let pendingSetFit = Boolean(
      requestedSet &&
      !initialUrl.searchParams.get(PARCEL_QUERY_PARAM) &&
      !initialUrl.searchParams.get(PLACE_HIGHLIGHT_QUERY_PARAM)
    );
    let activeSet: MapSelectionSetPublicDto | undefined;
    let setGeometry: EditorialFeatureCollection | undefined;
    const disabledSetParts = new Set<ParcelPart>();
    const disabledPlaceLayers = new Set<PlaceMapLayer>();
    const placeLayerLoads = new Map<PlaceMapLayer, PlaceMapLayerLoad>();
    const pendingLayerFits = new Set<PlaceMapLayer>();
    const placeLayersBySlug = new Map<string, PlaceMapLayer>();
    let preserveLayerCamera = false;
    const setPlaceLayer = (layer: PlaceMapLayer, enabled: boolean): void => {
      if (enabled === enabledPlaceLayers.includes(layer)) return;
      enabledPlaceLayers = enabled
        ? [...enabledPlaceLayers, layer]
        : enabledPlaceLayers.filter((candidate) => candidate !== layer);
    };
    const getIndexedLayer = (slug: string): PlaceMapLayer | undefined =>
      placeLayersBySlug.get(slug) ?? places.find((place) => place.slug === slug)?.mapLayer;
    const readyParcelParts = new Set<ParcelPart>();
    const cancelInitialFit = (): void => {
      pendingPartFit = undefined;
      pendingSetFit = false;
    };
    const syncSetPlaces = (): void => {
      if (!map || !mapClusterer) return;
      setPlaces.clear();
      for (const slug of activeSet?.places ?? []) setPlaces.add(slug);
      for (const [place] of markerContents) {
        const marker = setMarkers.get(place.slug);
        if (!marker || (setPlaces.has(place.slug) && isPlaceVisible(place))) continue;
        map.removeChild(marker);
        setMarkers.delete(place.slug);
      }
      mapClusterer.update({
        features: createMapFeatures(
          places.filter((place) => isPlaceVisible(place) && !setPlaces.has(place.slug))
        )
      });
      for (const [place, content] of markerContents) {
        const isMember = setPlaces.has(place.slug);
        if (place.geometry && (content.dataset.selectionSet === 'true') !== isMember) {
          if (visibleGeometry.delete(place.slug))
            for (const object of mapEditorialObjects.get(place.slug) ?? []) map.removeChild(object);
          const color =
            getComputedStyle(mapContainer!).getPropertyValue('--parcel-map-set').trim() ||
            document.documentElement.style.getPropertyValue('--parcel-map-set').trim();
          const geometry = isMember
            ? {
                type: 'FeatureCollection' as const,
                features: place.geometry.features.map((feature) => ({
                  ...feature,
                  markerColor: color,
                  stroke: color,
                  strokeWidth: 3,
                  strokeOpacity: 1,
                  fill: color,
                  fillOpacity: 0.22
                }))
              }
            : place.geometry;
          mapEditorialObjects.set(place.slug, createEditorialMapObjects(window.ymaps3, geometry));
        }
        if (isMember) content.dataset.selectionSet = 'true';
        else delete content.dataset.selectionSet;
        const currentMarker = setMarkers.get(place.slug);
        if (isMember && isPlaceVisible(place) && !currentMarker) {
          const marker = new window.ymaps3.YMapMarker(
            {
              coordinates: [place.coordinates.lng, place.coordinates.lat]
            },
            content
          );
          setMarkers.set(place.slug, marker);
          map.addChild(marker);
        }
        updateGeometryVisibility(place);
      }
    };
    const fitSelectionSet = (): void => {
      if (!activeSet || !map) return;
      const setMembers = places.filter(
        (place) => setPlaces.has(place.slug) && isPlaceVisible(place)
      );
      if (setMembers.length !== setPlaces.size) return;
      const parts = new Set(
        activeSet.parcels.map((code) => code.slice(0, 3).toLowerCase() as ParcelPart)
      );
      if ([...parts].some((part) => !readyParcelParts.has(part) || !selectedParts.includes(part)))
        return;
      const members = [...parts]
        .flatMap((part) => parcelData.get(part) ?? [])
        .filter((item) => activeSet?.parcels.includes(item.code));
      if (members.length !== activeSet.parcels.length) {
        setError = 'Не удалось показать весь набор.';
        return;
      }
      if (!pendingSetFit) return;
      const bounds = getSelectionSetBounds(members, setMembers, setGeometry);
      if (!bounds) return;
      pendingSetFit = false;
      map.update({
        location: { bounds, duration: getMapZoomDuration(), easing: 'ease-in-out' },
        margin: updateCameraMargin()
      });
    };
    clearSet = (): void => {
      requestedSet = undefined;
      activeSet = undefined;
      setGeometry = undefined;
      clearSetGeometry();
      pendingSetFit = false;
      setError = undefined;
      outlineError = false;
      parcelLayer?.setMembership([]);
      syncSetPlaces();
      window.history.replaceState(
        window.history.state,
        '',
        getUrlWithoutSelectionSet(window.location.href)
      );
      mapContainer?.focus({ preventScroll: true });
    };
    const detailsCache = new Map<string, ParcelDetailsPublicDto>();
    const detailsRequests = new Map<string, Promise<ParcelDetailsPublicDto>>();
    const positionPopup = (): void => {
      if (!selectedParcel || !mapContainer || !mapRoot) return;
      const rect = mapContainer.getBoundingClientRect();
      const anchor = anchorElement?.isConnected ? anchorElement.getBoundingClientRect() : undefined;
      const width = popupElement?.offsetWidth || Math.min(240, Math.max(0, rect.width - 24));
      const height = popupElement?.offsetHeight || 160;
      const top = Math.min(112, Math.max(12, rect.height / 4));
      const bottom = Math.min(48, Math.max(12, rect.height / 5));
      const x = anchor ? anchor.left - rect.left + anchor.width / 2 : rect.width / 2;
      const y = anchor ? anchor.top - rect.top + anchor.height / 2 : rect.height / 2;
      const gap = 40;
      const maxY = rect.height - bottom - height;
      let popupX = Math.max(12, Math.min(rect.width - width - 12, x - width / 2));
      let popupY: number;
      if (y - height - gap >= top && y - height - gap <= maxY) {
        popupY = y - height - gap;
      } else if (y + gap <= maxY) {
        popupY = Math.max(top, y + gap);
      } else if (
        anchor &&
        x >= 0 &&
        x <= rect.width &&
        y >= 0 &&
        y <= rect.height &&
        x + gap + width <= rect.width - 12
      ) {
        popupX = x + gap;
        popupY = Math.max(top, Math.min(maxY, y - height / 2));
      } else if (
        anchor &&
        x >= 0 &&
        x <= rect.width &&
        y >= 0 &&
        y <= rect.height &&
        x - gap - width >= 12
      ) {
        popupX = x - gap - width;
        popupY = Math.max(top, Math.min(maxY, y - height / 2));
      } else {
        popupY = Math.max(top, Math.min(maxY, y - height - gap));
      }
      const arrowX = x - popupX;
      const panel = popupElement?.querySelector<HTMLElement>('.parcel-map-popup__panel');
      const panelRadius = panel
        ? Number.parseFloat(getComputedStyle(panel).borderRadius)
        : Infinity;
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      // The arrow is a rotated .75rem square; leave .0625rem clear of the rounded corner.
      const arrowInset = Math.max(12, panelRadius + rootFontSize * (0.75 / Math.SQRT2 + 0.0625));
      let arrow: 'up' | 'down' | undefined;
      if (
        anchor &&
        x >= 0 &&
        x <= rect.width &&
        y >= 0 &&
        y <= rect.height &&
        arrowX >= arrowInset &&
        arrowX <= width - arrowInset
      ) {
        if (y >= popupY + height + 16 && y - popupY - height <= gap + 8) arrow = 'down';
        else if (y <= popupY - 16 && popupY - y <= gap + 8) arrow = 'up';
      }
      popupPosition = {
        x: popupX,
        y: popupY,
        arrowX,
        arrow
      };
    };
    const schedulePopupPosition = (): void => {
      if (positionFrame !== undefined) window.cancelAnimationFrame(positionFrame);
      positionFrame = window.requestAnimationFrame(() => {
        positionFrame = undefined;
        positionPopup();
      });
    };
    const loadDetails = async (code: string): Promise<ParcelDetailsPublicDto> => {
      const cached = detailsCache.get(code);
      if (cached) return cached;
      let pending = detailsRequests.get(code);
      if (!pending) {
        pending = (async () => {
          const response = await fetch(
            `/map/data/parcels/details/${encodeURIComponent(code)}.json`
          );
          if (!response.ok) throw new Error('Не удалось загрузить сведения об участке');
          const details = (await response.json()) as ParcelDetailsPublicDto;
          if (!details || details.code !== code || !Array.isArray(details.price?.history))
            throw new Error('Неверный формат сведений об участке');
          // Полную историю проверяет сборка; здесь защищаем только значения, показанные в попапе.
          const last = details.price.last;
          if (
            (details.area !== undefined && (!Number.isFinite(details.area) || details.area <= 0)) ||
            (last !== undefined && (!Number.isFinite(last) || last <= 0)) ||
            (details.price.history.length === 0 ? last !== undefined : last === undefined)
          )
            throw new Error('Неверный формат сведений об участке');
          return details;
        })();
        detailsRequests.set(code, pending);
        void pending.then(
          (details) => {
            detailsRequests.delete(code);
            if (!destroyed) detailsCache.set(code, details);
          },
          () => detailsRequests.delete(code)
        );
      }
      return pending;
    };
    const showDetails = (item: ParcelMapItem): void => {
      const revision = selectionRevision;
      selectedDetails = detailsCache.get(item.code);
      detailsError = false;
      detailsLoading = !selectedDetails;
      if (selectedDetails) return;
      void loadDetails(item.code).then(
        (details) => {
          if (destroyed || selectionRevision !== revision) return;
          selectedDetails = details;
          detailsLoading = false;
          schedulePopupPosition();
        },
        () => {
          if (destroyed || selectionRevision !== revision) return;
          detailsLoading = false;
          detailsError = true;
          schedulePopupPosition();
        }
      );
    };
    retryDetails = () => {
      if (selectedParcel && !detailsLoading) showDetails(selectedParcel);
    };
    const removePopupAnchor = (): void => {
      if (popupAnchor && map) map.removeChild(popupAnchor);
      anchorElement?.remove();
      popupAnchor = undefined;
      anchorElement = undefined;
      popupPosition = undefined;
      if (positionFrame !== undefined) window.cancelAnimationFrame(positionFrame);
      positionFrame = undefined;
    };
    const removeParcelQuery = (code?: string): void => {
      const url = getUrlWithoutParcel(window.location.href, code);
      if (url) window.history.replaceState(window.history.state, '', url);
    };
    const onParcelSelection = (item?: ParcelMapItem, source?: HTMLButtonElement): void => {
      if (destroyed) return;
      if (!item) {
        const previousCode = selectedParcel?.code;
        selectionRevision++;
        selectedParcel = undefined;
        selectedDetails = undefined;
        detailsLoading = false;
        detailsError = false;
        focusSource = undefined;
        removePopupAnchor();
        removeParcelQuery(previousCode);
        return;
      }
      selectedThisGesture = true;
      if (!focusingDirectLink) cancelInitialFit();
      if (!focusingDirectLink && pendingParcelCode) {
        pendingParcelCode = undefined;
        pendingParcelPart = undefined;
      }
      if (new URL(window.location.href).searchParams.get(PARCEL_QUERY_PARAM) !== item.code)
        window.history.replaceState(
          window.history.state,
          '',
          getUrlWithParcel(window.location.href, item.code)
        );
      if (selectedParcel?.code === item.code) {
        if (source && hasOffer(item)) {
          focusSource = source;
          void tick().then(() => {
            if (!destroyed && selectedParcel?.code === item.code && focusSource === source)
              popupClose?.focus({ preventScroll: true });
          });
        }
        return;
      }
      selectionRevision++;
      removePopupAnchor();
      selectedParcel = item;
      selectedDetails = undefined;
      detailsLoading = false;
      detailsError = false;
      focusSource = source;
      if (!hasOffer(item)) return;
      if (map) {
        anchorElement = document.createElement('div');
        anchorElement.className = 'parcel-map-popup-anchor';
        popupAnchor = new window.ymaps3.YMapMarker(
          { coordinates: item.labelCoordinates },
          anchorElement
        );
        map.addChild(popupAnchor);
      }
      positionPopup();
      schedulePopupPosition();
      if (!item.listing) showDetails(item);
      if (source) {
        void tick().then(() => {
          if (!destroyed && selectedParcel?.code === item.code && focusSource === source)
            popupClose?.focus({ preventScroll: true });
        });
      }
    };
    closeParcel = (restoreFocus = false): void => {
      const source = focusSource;
      parcelLayer?.clearSelection();
      if (!restoreFocus) return;
      if (source?.isConnected && mapContainer?.contains(source))
        source.focus({ preventScroll: true });
      else mapContainer?.focus({ preventScroll: true });
    };
    clearSelectedParcel = () => {
      cancelInitialFit();
      if (pendingParcelCode) {
        removeParcelQuery(pendingParcelCode);
        pendingParcelCode = undefined;
        pendingParcelPart = undefined;
      }
      parcelLayer?.clearSelection();
    };
    const onPointerDown = (event: PointerEvent): void => {
      cancelInitialFit();
      pointerStart = { x: event.clientX, y: event.clientY };
      pointerMoved = false;
      selectedThisGesture = false;
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (
        pointerStart &&
        Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6
      )
        pointerMoved = true;
    };
    mapContainer?.addEventListener('pointerdown', onPointerDown, { signal: markerEvents.signal });
    mapContainer?.addEventListener('pointermove', onPointerMove, { signal: markerEvents.signal });
    mapContainer?.addEventListener('wheel', cancelInitialFit, {
      signal: markerEvents.signal,
      passive: true
    });
    mapContainer?.addEventListener('keydown', cancelInitialFit, { signal: markerEvents.signal });
    const closeLayersOutside = (event: PointerEvent): void => {
      if (!layersControl?.contains(event.target as Node)) layersOpen = false;
    };
    const closeLayersOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (
        layersOpen &&
        (event.target === document ||
          event.target === document.body ||
          layersControl?.contains(event.target as Node))
      ) {
        layersOpen = false;
        layersButton?.focus();
        event.preventDefault();
        return;
      }
      if (
        !selectedParcel ||
        (event.target instanceof Element && event.target.closest('[role="dialog"]'))
      )
        return;
      if (
        event.target !== document &&
        event.target !== document.body &&
        !mapRoot?.contains(event.target as Node)
      )
        return;
      const restore = Boolean(popupElement?.contains(event.target as Node) || focusSource);
      closeParcel(restore);
      event.preventDefault();
    };
    document.addEventListener('pointerdown', closeLayersOutside);
    document.addEventListener('keydown', closeLayersOnEscape);
    const cancelFocusOnPointer = (): void => cancelClusterFocus();
    const cancelFocusOnMove = (event: FocusEvent): void => {
      if (
        pendingClusterFocusId !== undefined &&
        event.target !== mapContainer &&
        event.target !== pendingClusterSource
      )
        cancelClusterFocus();
    };
    document.addEventListener('pointerdown', cancelFocusOnPointer, true);
    document.addEventListener('focusin', cancelFocusOnMove);
    mapContainer?.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Tab') return;
        if (!event.shiftKey && event.target === mapContainer && pendingClusterSource?.isConnected) {
          event.preventDefault();
          return;
        }
        cancelClusterFocus();
      },
      { signal: markerEvents.signal }
    );
    const parcelRevisions = new Map<ParcelPart, number>();
    const parcelData = new Map<ParcelPart, ParcelMapPayload>();
    const parcelRequests = new Map<ParcelPart, Promise<ParcelMapPayload>>();
    let pendingParcelCode: string | undefined;
    let pendingParcelPart: ParcelPart | undefined;
    let retainUnknownParcelPart = false;
    let preserveParcelCamera = false;
    const requestedParcelCode =
      new URL(window.location.href).searchParams.get(PARCEL_QUERY_PARAM) || undefined;
    const parcelCode = requestedParcelCode?.toUpperCase();
    const loadParcelData = async (part: ParcelPart): Promise<ParcelMapPayload> => {
      const cached = parcelData.get(part);
      if (cached) return cached;
      let pending = parcelRequests.get(part);
      if (!pending) {
        pending = (async () => {
          const response = await fetch(`/map/data/parcels/${part}.json`);
          if (!response.ok) throw new Error('Не удалось загрузить участки');
          const data: unknown = await response.json();
          if (!Array.isArray(data)) throw new Error('Неверный формат данных участков');
          return data as ParcelMapPayload;
        })();
        parcelRequests.set(part, pending);
        void pending.then(
          () => parcelRequests.delete(part),
          () => parcelRequests.delete(part)
        );
      }
      const data = await pending;
      if (!destroyed) parcelData.set(part, data);
      return data;
    };
    const setParcelPart = (part: ParcelPart, checked: boolean): void => {
      selectedParts = checked
        ? selectedParts.includes(part)
          ? selectedParts
          : [...selectedParts, part]
        : selectedParts.filter((selected) => selected !== part);
    };
    const enableParcelPart = async (
      part: ParcelPart,
      code?: string,
      directLink = false
    ): Promise<void> => {
      const revision = (parcelRevisions.get(part) ?? 0) + 1;
      parcelRevisions.set(part, revision);
      setParcelPart(part, true);
      failedParts = failedParts.filter((failed) => failed !== part);
      const stillSelected = (): boolean =>
        !destroyed && parcelRevisions.get(part) === revision && selectedParts.includes(part);
      try {
        if (!map || !mapContainer) return;
        const data = await loadParcelData(part);
        if (!stillSelected() || !map || !mapContainer) return;
        const focusCode = pendingParcelCode && pendingParcelPart === part ? code : undefined;
        const canonical = focusCode
          ? data.find((item) => item.code === focusCode || item.aliases?.includes(focusCode))?.code
          : undefined;
        if (focusCode && !canonical) {
          removeParcelQuery(pendingParcelCode);
          pendingParcelCode = undefined;
          pendingParcelPart = undefined;
          if (
            directLink &&
            !retainUnknownParcelPart &&
            !activeSet?.parcels.some((member) => member.startsWith(`${part.toUpperCase()}-`))
          ) {
            setParcelPart(part, false);
            return;
          }
        }
        if (!parcelLayer) {
          const { createParcelLayer } = await import('./parcel-layer');
          if (!stillSelected() || !map || !mapContainer) return;
          if (!parcelLayer)
            parcelLayer = createParcelLayer(
              map,
              window.ymaps3,
              mapContainer,
              onParcelSelection,
              getMapZoomDuration,
              () => cameraMargin,
              (failed) => {
                if (requestedSet && activeSet) outlineError = failed;
              }
            );
          parcelLayer.setMembership(activeSet?.parcels ?? [], activeSet?.outline);
        }
        parcelLayer.enable(part, data);
        readyParcelParts.add(part);
        parcelLayer.updateViewport(map.zoom, map.bounds);
        if (part === pendingPartFit) {
          pendingPartFit = undefined;
          const bounds = getSelectionSetBounds(data, []);
          if (bounds) {
            preserveLayerCamera = true;
            map.update({ location: { bounds, duration: 0 }, margin: updateCameraMargin() });
          }
        }
        fitSelectionSet();
        if (canonical && pendingParcelCode) {
          if (
            new URL(window.location.href).searchParams.get(PARCEL_QUERY_PARAM) !== pendingParcelCode
          )
            return;
          focusingDirectLink = true;
          try {
            if (!parcelLayer.focus(canonical))
              throw new Error('Номер найден, но контур участка недоступен');
          } finally {
            focusingDirectLink = false;
          }
          preserveParcelCamera = true;
          pendingParcelCode = undefined;
          pendingParcelPart = undefined;
        }
      } catch (reason) {
        if (!stillSelected()) return;
        parcelLayer?.disable(part, false);
        readyParcelParts.delete(part);
        parcelData.delete(part);
        console.error('Parcel layer error:', reason);
        failedParts = failedParts.includes(part) ? failedParts : [...failedParts, part];
        setParcelPart(part, false);
      }
    };
    toggleParcelPart = (part: ParcelPart, checked: boolean): void => {
      pendingPartFit = undefined;
      if (!checked) {
        pendingSetFit = false;
        disabledSetParts.add(part);
        readyParcelParts.delete(part);
        parcelRevisions.set(part, (parcelRevisions.get(part) ?? 0) + 1);
        setParcelPart(part, false);
        failedParts = failedParts.filter((failed) => failed !== part);
        parcelLayer?.disable(part);
        if (pendingParcelCode && pendingParcelPart === part) {
          removeParcelQuery(pendingParcelCode);
          pendingParcelCode = undefined;
          pendingParcelPart = undefined;
        }
        return;
      }
      disabledSetParts.delete(part);
      void enableParcelPart(part, pendingParcelPart === part ? parcelCode : undefined);
    };
    toggleAllParcels = (): void => {
      const checked = !allParcelsSelected;
      if (checked && pendingParcelPart && selectedParts.includes(pendingParcelPart))
        retainUnknownParcelPart = true;
      for (const part of PARCEL_PARTS)
        if (selectedParts.includes(part) !== checked) toggleParcelPart(part, checked);
    };
    let highlightTimer: number | undefined;
    const requestedSlug = !requestedParcelCode
      ? initialUrl.searchParams.get(PLACE_HIGHLIGHT_QUERY_PARAM) || undefined
      : undefined;
    let pendingHighlight = requestedSlug;
    let highlightLayer: PlaceMapLayer | undefined;
    let highlightedPlace: PlaceMapItem | undefined;

    const clearPlaceHighlight = (): void => {
      if (highlightTimer !== undefined) window.clearTimeout(highlightTimer);
      highlightTimer = undefined;
      if (!highlightedPlace) return;
      const place = highlightedPlace;
      const marker = markerContents.find(([candidate]) => candidate.slug === place.slug)?.[1];
      if (marker) {
        delete marker.dataset.highlighted;
        marker.removeAttribute('aria-current');
      }
      setGeometryState(place, highlightedGeometry, false);
      highlightedPlace = undefined;
      removeHighlightQuery(place.slug);
    };

    const canFitPlaceLayer = (layer: PlaceMapLayer): boolean =>
      Boolean(
        PLACE_MAP_LAYER_OPTIONS[layer]?.fit &&
        !requestedSet &&
        !pendingHighlight &&
        !highlightedPlace &&
        !selectedParcel &&
        !pendingParcelCode
      );

    const fitVisiblePlaceLayer = (layer: PlaceMapLayer): void => {
      if (
        !map ||
        !canFitPlaceLayer(layer) ||
        !places.some((place) => place.mapLayer === layer && isPlaceVisible(place))
      )
        return;
      const visiblePlaces = places.filter(isPlaceVisible).map((place) => ({
        ...place,
        geometry: visibleGeometry.has(place.slug) ? place.geometry : undefined
      }));
      const visibleParcels = selectedParts
        .filter((part) => readyParcelParts.has(part))
        .flatMap((part) => parcelData.get(part) ?? []);
      const bounds = getSelectionSetBounds(visibleParcels, visiblePlaces);
      if (!bounds) return;
      cancelClusterFocus();
      preserveLayerCamera = true;
      map.update({ location: { bounds, duration: 0 }, margin: updateCameraMargin() });
    };

    const startPlaceHighlight = (place: PlaceMapItem): void => {
      const marker = markerContents.find(([candidate]) => candidate.slug === place.slug)?.[1];

      if (!marker) {
        highlightedPlace = undefined;
        removeHighlightQuery(place.slug);
        return;
      }

      marker.dataset.highlighted = 'true';
      marker.setAttribute('aria-current', 'location');
      setGeometryState(place, highlightedGeometry, true);
      focusPlace(place, getMapZoomDuration());
      highlightTimer = window.setTimeout(clearPlaceHighlight, HIGHLIGHT_DURATION_MS);
    };

    const resolvePlaceHighlight = (): void => {
      if (!pendingHighlight) return;
      const slug = pendingHighlight;
      pendingHighlight = undefined;
      if (new URL(window.location.href).searchParams.get(PLACE_HIGHLIGHT_QUERY_PARAM) !== slug)
        return;
      const place = places.find((candidate) => candidate.slug === slug);
      if (!place || !isPlaceVisible(place)) {
        removeHighlightQuery(slug);
        return;
      }
      highlightedPlace = place;
      startPlaceHighlight(place);
    };

    const registerPlaces = (items: readonly PlaceMapItem[]): void => {
      for (const place of items) {
        markerContents.push([place, createMarkerContent(place)]);
        if (place.geometry)
          mapEditorialObjects.set(
            place.slug,
            createEditorialMapObjects(window.ymaps3, place.geometry)
          );
      }
    };

    const applyPlaceLayer = (layer: PlaceMapLayer, loaded?: LoadedPlaceMapLayer): void => {
      if (!enabledPlaceLayers.includes(layer)) return;
      if (loaded && !places.some((place) => place.mapLayer === layer)) {
        places = [...places, ...loaded.places];
        registerPlaces(loaded.places);
      }
      refreshMarkerContents();
      syncSetPlaces();
      syncRoads(layer, loaded?.roads);
      if (layer === highlightLayer) resolvePlaceHighlight();
      if (pendingLayerFits.delete(layer)) fitVisiblePlaceLayer(layer);
      fitSelectionSet();
    };

    const enablePlaceLayer = (layer: PlaceMapLayer): void => {
      const load = placeLayerLoads.get(layer);
      if (disabledPlaceLayers.has(layer) || load?.status === 'failed') return;
      setPlaceLayer(layer, true);
      if (!dataUrl || load?.status === 'loaded') {
        applyPlaceLayer(layer, load?.status === 'loaded' ? load : undefined);
        return;
      }
      if (load?.status === 'pending') return;
      placeLayerLoads.set(layer, { status: 'pending' });
      void (async () => {
        try {
          const data = await fetchMapData(withBase(`/map/data/layers/${layer}.json`));
          if (destroyed || setupFailed) return;
          const payload = data as PlaceMapLayerPayloadDto;
          const loaded: LoadedPlaceMapLayer = {
            status: 'loaded',
            places: payload.places.map(toPlaceMapItem),
            roads: payload.roads
          };
          placeLayerLoads.set(layer, loaded);
          applyPlaceLayer(layer, loaded);
        } catch (reason) {
          if (destroyed || setupFailed) return;
          if (!enabledPlaceLayers.includes(layer)) {
            placeLayerLoads.delete(layer);
            return;
          }
          console.error('Place layer error:', layer, reason);
          placeLayerLoads.set(layer, { status: 'failed' });
          setPlaceLayer(layer, false);
          pendingLayerFits.delete(layer);
          if (layer === highlightLayer) resolvePlaceHighlight();
        }
      })();
    };

    togglePlaceLayer = (layer, checked): void => {
      pendingPartFit = undefined;
      if (checked) {
        if (enabledPlaceLayers.includes(layer)) return;
        disabledPlaceLayers.delete(layer);
        if (placeLayerLoads.get(layer)?.status === 'failed') placeLayerLoads.delete(layer);
        if (canFitPlaceLayer(layer)) pendingLayerFits.add(layer);
        enablePlaceLayer(layer);
        return;
      }
      setPlaceLayer(layer, false);
      disabledPlaceLayers.add(layer);
      pendingLayerFits.delete(layer);
      pendingSetFit = false;
      cancelClusterFocus();
      if (layer === highlightLayer) resolvePlaceHighlight();
      if (highlightedPlace?.mapLayer === layer) clearPlaceHighlight();
      syncRoads(layer);
      refreshMarkerContents();
      for (const [place, content] of markerContents) {
        if (isPlaceVisible(place)) continue;
        if (content === document.activeElement) mapContainer?.focus({ preventScroll: true });
        markerHoveredGeometry.delete(place.slug);
        focusedGeometry.delete(place.slug);
      }
      syncSetPlaces();
    };

    installYandexMapsRuntimeHeadPersistence();

    refreshMapLayout = (): void => {
      if (destroyed || setupFailed) return;

      positionPopup();
      if (preserveLayerCamera || preserveSetCamera || preserveParcelCamera || selectedParcel)
        return;

      if (highlightedPlace) {
        focusPlace(highlightedPlace, 0);
        return;
      }

      fitPlaces();
    };

    void (async () => {
      try {
        const sdkRequest = loadYandexMaps();
        const baseRequest = dataUrl
          ? fetchMapData(dataUrl).then((payload) => payload as PlaceMapBasePayloadDto)
          : undefined;
        const objectsRequest = Promise.all([
          baseRequest,
          // The module extends SDK classes at evaluation time; load it alongside layout, not before SDK.
          sdkRequest.then(() => {
            if (destroyed || setupFailed) return;
            return import('@yandex/ymaps3-clusterer');
          })
        ]);
        const basemapRequest = (async () => {
          await sdkRequest;
          if (destroyed || setupFailed || !mapContainer) return;
          const ymaps3 = window.ymaps3;
          if (!ymaps3) throw new Error('Yandex Maps API недоступен');
          await waitForStableLayout();
          if (destroyed || setupFailed || !mapContainer) return;

          schemeLayer = new ymaps3.YMapDefaultSchemeLayer({
            layers: {
              ground: { zIndex: 0 },
              buildings: { zIndex: 1 },
              icons: { visible: false, zIndex: 2 },
              labels: { zIndex: 3 }
            }
          });
          map = new ymaps3.YMap(
            mapContainer,
            {
              location: getCurrentPlaceLocation(),
              margin: updateCameraMargin(),
              behaviors: mapBehaviors(),
              mode: 'vector',
              copyrightsPosition: 'bottom left',
              distributionPosition: 'bottom right'
            },
            [schemeLayer, new ymaps3.YMapDefaultFeaturesLayer()]
          );
          // The SDK creates the logo link with a background image and no text.
          mapContainer
            .querySelector(
              'a.ymaps3--map-copyrights__logo:empty:not([aria-label], [aria-labelledby], [title])'
            )
            ?.setAttribute('aria-label', 'Яндекс Карты');
        })();
        // Observe both branches immediately, including failures before SDK/layout readiness.
        const [, [base, clusterer]] = await Promise.all([basemapRequest, objectsRequest]);
        if (destroyed || setupFailed || !map || !mapContainer || !clusterer) return;
        const { YMapClusterer, clusterByGrid } = clusterer;

        if (base) {
          places = base.places.map(toPlaceMapItem);
          for (const layer of PLACE_MAP_LAYERS) {
            for (const slug of base.placeLayers?.[layer] ?? []) placeLayersBySlug.set(slug, layer);
          }
        }
        highlightLayer = pendingHighlight ? getIndexedLayer(pendingHighlight) : undefined;
        if (highlightLayer) setPlaceLayer(highlightLayer, true);
        if (
          !requestedParcelCode &&
          initialUrl.searchParams.has(PLACE_HIGHLIGHT_QUERY_PARAM) &&
          !pendingHighlight
        ) {
          removeHighlightQuery(requestedSlug);
        }
        const ymaps3 = window.ymaps3;
        const { YMapListener, YMapMarker } = ymaps3;

        registerPlaces(places);
        refreshMarkerContents();
        mapListener = new YMapListener({
          onUpdate: ({ location }) => {
            updateMarkerScale(location.zoom);
            parcelLayer?.updateViewport(location.zoom, location.bounds);
            schedulePopupPosition();
          },
          onResize: () => {
            if (map) parcelLayer?.updateViewport(map.zoom, map.bounds);
            schedulePopupPosition();
          },
          onClick: (object) => {
            if (!object && !pointerMoved && !selectedThisGesture) clearSelectedParcel?.();
            pointerStart = undefined;
            selectedThisGesture = false;
          }
        });
        mapClusterer = new YMapClusterer({
          method: clusterByGrid({ gridSize: CLUSTER_GRID_SIZE }),
          features: createMapFeatures(places.filter(isPlaceVisible)),
          maxZoom: PLACE_FOCUS_ZOOM - 1,
          onRender: (clusters) => {
            const visibleMarkers = new Set(
              clusters
                .filter(({ features }) => features.length === 1)
                .map(({ features }) => String(features[0]!.id))
            );
            for (const [place] of markerContents) {
              if (setPlaces.has(place.slug)) continue;
              if (visibleMarkers.has(place.slug)) continue;
              setGeometryState(place, markerHoveredGeometry, false);
              setGeometryState(place, focusedGeometry, false);
            }
            if (clusterFocusFrame !== undefined) window.cancelAnimationFrame(clusterFocusFrame);
            clusterFocusFrame = undefined;
            clusterFocusMarkerRendered =
              pendingClusterFocusId !== undefined &&
              visibleMarkers.has(String(pendingClusterFocusId));
            clusterFocusClusterRendered = false;
            if (
              pendingClusterFocusId !== undefined &&
              clusters.some(
                ({ features }) =>
                  features.length > 1 && features.some(({ id }) => id === pendingClusterFocusId)
              )
            ) {
              clusterFocusFrame = window.requestAnimationFrame(() => {
                clusterFocusFrame = undefined;
                clusterFocusClusterRendered = true;
                restoreClusterFocus();
              });
            }
            restoreClusterFocus();
          },
          marker: (feature) => {
            const content = markerContents.find(([place]) => place.slug === feature.id)?.[1];

            if (!content) throw new Error(`Не найден маркер места ${feature.id}`);

            return new YMapMarker({ coordinates: feature.geometry.coordinates }, content);
          },
          cluster: (coordinates, features) =>
            new YMapMarker({ coordinates }, createClusterContent(features))
        });
        map.addChild(mapListener);
        map.addChild(mapClusterer);
        updateMarkerScale(map.zoom);

        if (!highlightLayer || !dataUrl) resolvePlaceHighlight();
        mapReady = true;
        if (dataUrl) for (const layer of enabledPlaceLayers) enablePlaceLayer(layer);
        if (requestedParcelCode) {
          if (!parcelCode || !PARCEL_CODE.test(parcelCode)) {
            removeParcelQuery(requestedParcelCode);
          } else {
            pendingParcelCode = requestedParcelCode;
            pendingParcelPart = parcelCode.slice(0, 3).toLowerCase() as ParcelPart;
            retainUnknownParcelPart = initialLayers.includes(pendingParcelPart);
            void enableParcelPart(pendingParcelPart, parcelCode, true);
          }
        }
        for (const part of PARCEL_PARTS) {
          if (initialLayers.includes(part) && part !== pendingParcelPart)
            void enableParcelPart(part);
        }
        const setId = requestedSet;
        if (setId) {
          void (async () => {
            try {
              if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(setId)) throw new Error('Invalid set id');
              const response = await fetch(
                `/map/data/selection-sets/${encodeURIComponent(setId)}.json`
              );
              if (!response.ok) throw new Error('Set unavailable');
              const definition = (await response.json()) as MapSelectionSetPublicDto;
              if (destroyed || setupFailed || requestedSet !== setId) return;
              if (
                definition.id !== setId ||
                !Array.isArray(definition.parcels) ||
                !Array.isArray(definition.places) ||
                typeof definition.outline !== 'boolean'
              )
                throw new Error('Invalid set data');
              const memberLayers = new Set<PlaceMapLayer>();
              for (const slug of definition.places) {
                const layer = getIndexedLayer(slug);
                if (layer) memberLayers.add(layer);
                else if (!places.some((place) => place.slug === slug))
                  throw new Error('Missing set place');
              }
              if (definition.geometry) {
                const geometry = fromPublicEditorialGeometry(definition.geometry);
                const objects = createEditorialMapObjects(ymaps3, geometry);
                for (const object of objects) {
                  map.addChild(object);
                  setGeometryObjects.push(object);
                }
                setGeometry = geometry;
              }
              activeSet = definition;
              for (const layer of memberLayers) enablePlaceLayer(layer);
              syncSetPlaces();
              parcelLayer?.setMembership(definition.parcels, definition.outline);
              const parts = new Set(
                definition.parcels.map((code) => code.slice(0, 3).toLowerCase() as ParcelPart)
              );
              for (const part of parts) {
                if (disabledSetParts.has(part)) continue;
                if (!PARCEL_PARTS.includes(part)) throw new Error('Unknown set part');
                if (!selectedParts.includes(part)) void enableParcelPart(part);
              }
              fitSelectionSet();
            } catch (reason) {
              if (destroyed || requestedSet !== setId) return;
              setGeometry = undefined;
              clearSetGeometry();
              console.error('Selection set error:', reason);
              setError = 'Не удалось показать набор.';
            }
          })();
        }
        const currentMap = map;
        const control = await createOpenMapsControl(ymaps3, 'bottom right');
        if (destroyed || map !== currentMap) return;
        map.addChild(control);
      } catch (reason) {
        if (destroyed) return;
        setupFailed = true;
        console.error('Places map setup error:', reason);
        for (const part of PARCEL_PARTS)
          parcelRevisions.set(part, (parcelRevisions.get(part) ?? 0) + 1);
        parcelLayer?.destroy();
        parcelLayer = undefined;
        onParcelSelection();
        if (highlightTimer !== undefined) window.clearTimeout(highlightTimer);
        clearMap();

        removeHighlightQuery(highlightedPlace?.slug ?? requestedSlug);
        highlightedPlace = undefined;
        error = reason instanceof Error ? reason.message : 'Карта недоступна';
      }
    })();

    return () => {
      destroyed = true;
      pendingSetFit = false;
      document.removeEventListener('pointerdown', closeLayersOutside);
      document.removeEventListener('keydown', closeLayersOnEscape);
      document.removeEventListener('pointerdown', cancelFocusOnPointer, true);
      document.removeEventListener('focusin', cancelFocusOnMove);
      for (const part of PARCEL_PARTS)
        parcelRevisions.set(part, (parcelRevisions.get(part) ?? 0) + 1);
      parcelLayer?.destroy();
      removePopupAnchor();
      clearSelectedParcel = undefined;
      refreshMapLayout = undefined;
      if (highlightTimer !== undefined) {
        window.clearTimeout(highlightTimer);
      }
      clearMap();
    };
  });
</script>

<svelte:window onfocus={refreshVisibleMarkers} onpageshow={refreshVisibleMarkers} />
<svelte:document onvisibilitychange={refreshVisibleMarkers} />

<div bind:this={mapRoot} data-testid="place-map" class="place-map">
  {#if error}
    <div class="map-placeholder map-placeholder--error" role="status">
      <div class="map-error-panel">
        <p class="map-error-title">Карта сейчас недоступна</p>
        {#if errorPlace}
          <a href={errorPlace.url} class="site-text-link map-error-link">
            Открыть карточку «{errorPlace.name}»
          </a>
        {/if}
      </div>
    </div>
  {/if}

  <div
    bind:this={mapContainer}
    {@attach observeCanvasSize}
    class="place-map__canvas"
    tabindex="-1"
  ></div>
  {#if roadsShown}
    <div class="road-map-legend">
      <p>Дорожное покрытие</p>
      <ul role="list">
        {#each ROAD_SURFACES as { key, label, stroke } (key)}
          <li>
            <svg width="30" height="8" viewBox="0 0 30 8" aria-hidden="true">
              <path
                d="M0 4h30"
                stroke={stroke.color}
                stroke-width={stroke.width}
                stroke-dasharray={stroke.dash?.join(' ')}
              />
            </svg>
            {label}
          </li>
        {/each}
      </ul>
    </div>
    <div class="road-map-credit">
      <span>© <a href={OSM_SOURCE}>OpenStreetMap</a></span>
    </div>
  {/if}
  {#if selectedParcel && hasOffer(selectedParcel)}
    <div
      bind:this={popupElement}
      class="parcel-map-popup"
      style:left={`${popupPosition?.x ?? 12}px`}
      style:top={`${popupPosition?.y ?? 112}px`}
      role="group"
      aria-label={`Участок ${selectedParcel.code}`}
    >
      <div class="parcel-map-popup__panel">
        <div class="parcel-map-popup__header">
          <div class="parcel-map-popup__title">
            <strong
              ><span class="ui-visually-hidden">Участок {selectedParcel.code}</span><span
                aria-hidden="true">{selectedParcel.code.split('-')[1] ?? selectedParcel.code}</span
              ></strong
            >
            {#if !selectedParcel.listing && selectedParcel.status === 'reserved'}
              <span
                class="parcel-map-popup__lock"
                role="img"
                aria-label="Забронирован"
                title="Забронирован"
                ><svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                  ><rect x="3" y="7" width="10" height="7" rx="1" /><path
                    d="M5 7V5a3 3 0 0 1 6 0v2"
                  /></svg
                ></span
              >
            {/if}
            <span class="parcel-map-popup__part">{PARCEL_PART_NAMES[selectedParcel.part]}</span>
          </div>
          <button
            bind:this={popupClose}
            type="button"
            class="parcel-map-popup__close"
            aria-label="Закрыть сведения об участке"
            onclick={() => closeParcel(true)}
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        {#if selectedParcel.house}
          <p class="parcel-map-popup__house">
            <span class="parcel-map-icon--house" role="img" aria-label="Дом"></span>
            {#if selectedParcel.house.areaM2}
              {areaFormatter.format(selectedParcel.house.areaM2)} м²
            {/if}
          </p>
        {/if}
        {#if detailsLoading}
          <p role="status">Загружаем сведения…</p>
        {:else if detailsError}
          <p role="alert">Не удалось загрузить сведения об участке.</p>
          <button type="button" class="parcel-map-popup__retry" onclick={retryDetails}
            >Повторить</button
          >
        {:else if selectedParcel.listing || selectedDetails}
          {@const area = selectedParcel.listing ? selectedParcel.area : selectedDetails?.area}
          <p class="parcel-map-popup__area">
            {area ? `${areaFormatter.format(area / 100)} сот.` : 'Нет данных о площади'}
          </p>
        {/if}
        <p class="parcel-map-popup__price">
          {#if selectedParcel.listing || selectedDetails}
            {@const price = selectedParcel.listing?.price ?? selectedDetails?.price.last}
            {#if price}
              <strong>{priceFormatter.format(price)} ₽</strong>
            {:else}
              <span>Нет данных о цене</span>
            {/if}
          {/if}
          <a
            class="site-text-link"
            href={`/buy/?p=${selectedParcel.code}`}
            aria-label={`Участок ${selectedParcel.code} в каталоге`}>в каталоге</a
          >
        </p>
        {#if selectedParcel.listing}
          <a class="site-text-link" href={selectedParcel.listing.url}>Частное объявление</a>
        {/if}
      </div>
      {#if popupPosition?.arrow}
        <span
          class="parcel-map-popup__arrow"
          class:parcel-map-popup__arrow--up={popupPosition.arrow === 'up'}
          class:parcel-map-popup__arrow--down={popupPosition.arrow === 'down'}
          style:left={`${popupPosition.arrowX}px`}
          aria-hidden="true"
        ></span>
      {/if}
    </div>
  {/if}
  {#if !error}
    <div class="parcel-map-controls">
      {#if requestedSet}
        <button type="button" class="parcel-map-clear-set" onclick={clearSet}>Снять набор</button>
        {#if setError || outlineError}<p class="parcel-map-set-error" role="alert">
            {setError ?? 'Не удалось показать общую обводку.'}
          </p>{/if}
      {/if}
      <div class="parcel-map-layers" bind:this={layersControl}>
        <button
          bind:this={layersButton}
          type="button"
          class="parcel-map-layers-button"
          aria-label="Слои"
          aria-expanded={layersOpen}
          aria-controls="parcel-map-layer-list"
          disabled={!mapReady}
          onclick={() => (layersOpen = !layersOpen)}
        >
          <svg class="parcel-map-layer-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {#if selectedParts.length > 0 || enabledPlaceLayers.length > 0}
            <span class="parcel-map-selection-marker" aria-hidden="true">✓</span>
          {/if}
        </button>
        <div id="parcel-map-layer-list" class="parcel-map-layer-list" hidden={!layersOpen}>
          <label class="parcel-map-layer">
            <input
              type="checkbox"
              checked={allParcelsSelected}
              bind:indeterminate={someParcelsSelected}
              onchange={toggleAllParcels}
            />
            <img
              class="parcel-map-layer-icon"
              src="/icons/plots.webp"
              width="22"
              height="22"
              alt=""
              aria-hidden="true"
            />
            Участки
          </label>
          {#each PARCEL_PARTS as part (part)}
            {@const area =
              part === 'shf' ? forest : part === 'shv' ? village : part === 'shp' ? park : river}
            <label
              class={[
                'parcel-map-layer parcel-map-layer--part',
                { 'parcel-map-layer--error': failedParts.includes(part) }
              ]}
            >
              <input
                type="checkbox"
                checked={selectedParts.includes(part)}
                aria-invalid={failedParts.includes(part) ? 'true' : undefined}
                aria-describedby={failedParts.includes(part)
                  ? `parcel-map-error-${part}`
                  : undefined}
                onchange={(event) => toggleParcelPart(part, event.currentTarget.checked)}
              />
              {#if area}
                {@render area()}
              {:else}
                {PARCEL_PART_NAMES[part]}
              {/if}
              {#if failedParts.includes(part)}<span class="parcel-map-error-icon" aria-hidden="true"
                  >!</span
                >{/if}
            </label>
            {#if failedParts.includes(part)}
              <span id={`parcel-map-error-${part}`} class="ui-visually-hidden"
                >Не удалось показать участки.</span
              >
            {/if}
          {/each}
          <label class="parcel-map-layer">
            <input
              type="checkbox"
              checked={enabledPlaceLayers.includes('infra')}
              onchange={(event) => togglePlaceLayer('infra', event.currentTarget.checked)}
            />
            <img
              class="parcel-map-layer-icon"
              src="/icons/infrastructure.webp"
              width="22"
              height="22"
              alt=""
              aria-hidden="true"
            />
            Инфраструктура
          </label>
          <label class="parcel-map-layer">
            <input
              type="checkbox"
              checked={enabledPlaceLayers.includes('club')}
              onchange={(event) => togglePlaceLayer('club', event.currentTarget.checked)}
            />
            <img
              class="parcel-map-layer-icon"
              src="/icons/club.webp"
              width="22"
              height="22"
              alt=""
              aria-hidden="true"
            />
            Клубные места
          </label>
        </div>
      </div>
      {#if hasParcelParts}
        <a class="parcel-map-catalog" href="/buy/">Участки в продаже</a>
      {/if}
      {#each failedParts as part (part)}
        <span class="ui-visually-hidden" role="alert"
          >Не удалось показать участки: {PARCEL_PART_NAMES[part]}.</span
        >
      {/each}
    </div>
  {/if}
</div>

<style>
  .place-map {
    anchor-scope: --place-map-yandex-credit;
    --map-controls-top: 4.5rem;
    --parcel-map-boundary: oklch(55.4% 0.041 257.4);
    --parcel-map-selection: oklch(46.9% 0.067 241.9);
    --parcel-map-set: #7c3aed;
    position: relative;
    /* Keep SDK control layers below site navigation. */
    isolation: isolate;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--color-bg-soft);
  }

  .place-map__canvas {
    width: 100%;
    height: 100%;
  }

  .place-map__canvas:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: -0.1875rem;
    box-shadow: inset 0 0 0 0.3125rem var(--color-surface);
  }

  .road-map-legend {
    position: absolute;
    z-index: 2;
    inset-inline-end: 1rem;
    inset-block-start: var(--map-controls-top);
    max-inline-size: calc(100% - 5.5rem);
    padding: 0.375rem 0.625rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-text);
    font-size: 0.8125rem;
    line-height: 1.4;
    pointer-events: none;
  }

  .road-map-legend p {
    margin: 0 0 0.1875rem;
    font-weight: 600;
  }

  .road-map-legend ul {
    display: grid;
    gap: 0.125rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .road-map-legend li {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .road-map-credit {
    position: absolute;
    z-index: 3;
    /* Without anchor positioning, leave room for both SDK rows and their inset. */
    bottom: 56px;
    bottom: anchor(--place-map-yandex-credit top, 56px);
    left: 10px;
    display: grid;
    align-items: center;
    min-block-size: 1.5rem;
    color: #000;
    font:
      0.6875rem / 0.875rem Verdana,
      Arial,
      sans-serif;
  }

  .road-map-credit > span {
    padding: 0 4px 1px;
    border-radius: 3px;
    background: rgb(255 255 255 / 75%);
  }

  .road-map-credit a {
    color: inherit;
    text-decoration: underline;
  }

  .parcel-map-controls {
    position: absolute;
    top: var(--map-controls-top);
    left: 1rem;
    z-index: 4;
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.5rem;
    max-width: min(90%, 26rem);
    color: var(--color-text);
    font-size: 0.875rem;
  }

  .parcel-map-layers {
    position: relative;
    z-index: 1;
  }

  .parcel-map-catalog {
    display: inline-flex;
    align-self: center;
    align-items: center;
    min-height: 2rem;
    padding-inline: 0.5rem;
    border-radius: var(--radius-md);
    background: var(--surface-glass-reading);
    color: var(--color-text-muted);
    font-size: 0.8125rem;
    text-decoration: none;
  }

  .parcel-map-catalog:is(:hover, :focus-visible) {
    color: var(--color-primary);
    text-decoration: underline;
  }

  @media (max-width: 28rem) {
    .place-map:has(.parcel-map-catalog) .road-map-legend {
      inset-block-start: calc(var(--map-controls-top) + 3.25rem);
    }
  }

  .parcel-map-clear-set,
  .parcel-map-set-error {
    margin: 0;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-text);
    line-height: 1.4;
  }
  .parcel-map-clear-set {
    min-height: 2.75rem;
  }
  .parcel-map-set-error {
    max-width: 15rem;
  }

  :global(.place-map-marker[data-selection-set='true']) {
    outline: 3px solid var(--parcel-map-set);
    outline-offset: 3px;
    border-radius: 50%;
    box-shadow: 0 0 0 6px var(--color-surface);
  }

  .parcel-map-layers-button,
  .parcel-map-layer-list {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-text);
  }

  .parcel-map-layers-button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2.75rem;
    min-height: 2.75rem;
    border-radius: var(--radius-full);
    box-shadow: 0 0.125rem 0.4rem oklch(24% 0.04 145 / 0.16);
  }

  .parcel-map-selection-marker {
    position: absolute;
    top: -0.25rem;
    right: -0.25rem;
    display: grid;
    width: 1rem;
    height: 1rem;
    place-items: center;
    border: 1px solid var(--color-surface);
    border-radius: 50%;
    background: var(--color-primary);
    color: var(--color-surface);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    pointer-events: none;
  }

  .parcel-map-layer-list {
    position: absolute;
    top: calc(100% + 0.375rem);
    left: 0;
    min-width: 13rem;
    max-height: max(6rem, calc(100svh - 10rem));
    overflow-y: auto;
    padding: 0.25rem;
    border-radius: var(--radius-2xl);
    background: var(--surface-glass-reading);
    border-color: var(--surface-glass-border);
    -webkit-backdrop-filter: var(--surface-glass-filter);
    backdrop-filter: var(--surface-glass-filter);
    box-shadow: var(--surface-glass-highlight), var(--shadow-2);
  }

  .parcel-map-layer {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.75rem;
    padding: 0.5rem;
    border-radius: var(--radius-lg);
    text-align: left;
    cursor: pointer;
  }

  .parcel-map-layer--part {
    padding-left: 2.25rem;
  }

  .parcel-map-layer--error {
    background: color-mix(in srgb, var(--color-danger) 8%, var(--color-surface));
    color: var(--color-danger-text);
  }

  .parcel-map-error-icon {
    display: grid;
    width: 1.25rem;
    height: 1.25rem;
    flex: none;
    place-items: center;
    border: 2px solid currentColor;
    border-radius: 50%;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
  }

  .parcel-map-layer input {
    width: 1.125rem;
    height: 1.125rem;
    flex: none;
    accent-color: var(--color-primary);
  }

  .parcel-map-layer:focus-within {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: -0.1875rem;
  }

  .parcel-map-layer-icon {
    width: 1.375rem;
    height: 1.375rem;
    flex: none;
    color: var(--color-text-muted);
  }

  .parcel-map-controls button {
    font: inherit;
    cursor: pointer;
  }
  .parcel-map-catalog:is(:hover, :active),
  .parcel-map-controls button:hover:not(:disabled),
  .parcel-map-layer:is(:hover, :active) {
    background: var(--color-primary-soft);
  }
  .parcel-map-layer--error:is(:hover, :active) {
    background: color-mix(in srgb, var(--color-danger) 15%, var(--color-surface));
  }
  .parcel-map-controls button:disabled {
    cursor: wait;
  }
  .parcel-map-controls button:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
  }

  :global(.parcel-map-label) {
    display: grid;
    gap: 0.125rem;
    min-width: 2.75rem;
    min-height: 2.75rem;
    place-items: center;
    padding: 0.25rem;
    border: 0;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
    font-family: var(--font-body);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: auto;
    transform: translate(-50%, -50%);
  }

  :global(.ymaps3--marker:has(> :is(.parcel-map-label, .parcel-map-popup-anchor))) {
    pointer-events: none;
  }

  :global(.parcel-map-label:focus-visible) {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
  }

  :global(.parcel-map-label__number) {
    display: inline-flex;
    align-items: center;
    gap: 0.2em;
    padding: 0.125rem 0.375rem;
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-surface) 88%, transparent);
    box-shadow: 0 1px 2px oklch(24% 0.04 145 / 0.12);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
  }

  :global(.parcel-map-icon--house),
  :global(.parcel-map-icon--listing) {
    display: inline-block;
    width: 1em;
    height: 1em;
    background: currentColor;
  }

  :global(.parcel-map-icon--house) {
    clip-path: polygon(
      0 45%,
      50% 0,
      100% 45%,
      90% 45%,
      90% 100%,
      62% 100%,
      62% 60%,
      38% 60%,
      38% 100%,
      10% 100%,
      10% 45%
    );
  }

  :global(.parcel-map-icon--listing) {
    clip-path: polygon(0 0, 48% 0, 100% 52%, 52% 100%, 0 48%);
    background: radial-gradient(circle at 26% 26%, transparent 11%, currentColor 13%);
  }

  :global(.parcel-labels--compact .parcel-map-label) {
    min-width: 24px;
    min-height: 24px;
    padding: 0;
  }

  :global(.parcel-labels--compact .parcel-map-label__number) {
    font-size: 10px;
  }

  :global(.parcel-labels--compact .parcel-map-label__number:not(.parcel-map-label__number--group)) {
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
    text-shadow:
      0 0 2px var(--color-surface),
      0 0 4px var(--color-surface);
  }

  :global(.parcel-map-label__detail) {
    line-height: 1.25;
    text-shadow:
      0 0 2px var(--color-surface),
      0 0 4px var(--color-surface),
      0 0 6px var(--color-surface);
  }

  :global(.parcel-map-label__price) {
    font-size: 12px;
    font-weight: 600;
  }

  :global(.parcel-map-label__area) {
    color: var(--color-text-muted);
    font-size: 12px;
    font-weight: 400;
  }

  :global(.parcel-map-label--unavailable .parcel-map-label__number) {
    border-color: color-mix(in srgb, var(--color-border-strong) 25%, transparent);
    background: color-mix(in srgb, var(--color-neutral-border) 25%, var(--color-surface) 75%);
  }

  :global(.parcel-map-label--unavailable) {
    opacity: 0.7;
  }

  :global(.parcel-map-label--unavailable:focus-visible) {
    opacity: 1;
  }

  :global(.parcel-map-popup-anchor) {
    width: 1px;
    height: 1px;
    pointer-events: none;
  }

  .parcel-map-popup {
    position: absolute;
    z-index: 3;
    box-sizing: border-box;
    width: min(15rem, calc(100% - 1.5rem));
    max-height: calc(100% - min(7rem, 25%) - min(3rem, 20%));
    display: flex;
    flex-direction: column;
  }

  .parcel-map-popup__panel {
    min-height: 0;
    overflow-y: auto;
    padding: 0.75rem;
    border: 1px solid var(--surface-glass-border);
    border-radius: var(--radius-2xl);
    background: var(--surface-glass-reading);
    -webkit-backdrop-filter: var(--surface-glass-filter);
    backdrop-filter: var(--surface-glass-filter);
    box-shadow: var(--surface-glass-highlight), var(--shadow-2);
    color: var(--color-text);
    font-size: 0.875rem;
    line-height: 1.4;
  }

  .parcel-map-popup__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.375rem;
  }

  .parcel-map-popup__header strong {
    font-size: 1rem;
    line-height: 1.5rem;
  }

  .parcel-map-popup__title {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    white-space: nowrap;
  }

  .parcel-map-popup__part {
    color: var(--color-text-muted);
  }

  .parcel-map-popup__house {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .parcel-map-popup__area {
    color: var(--color-text-muted);
  }

  .parcel-map-popup__price {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
    margin-top: 0.5rem;
  }

  .parcel-map-popup__price a {
    font-size: 0.8125rem;
    white-space: nowrap;
    line-height: 1.5rem;
  }

  .parcel-map-popup__lock {
    align-self: center;
    display: inline-flex;
    color: var(--color-text-muted);
  }

  .parcel-map-popup__lock svg {
    width: 0.875rem;
    height: 0.875rem;
  }

  .parcel-map-popup__close,
  .parcel-map-popup__retry {
    min-width: 2.75rem;
    min-height: 2.75rem;
    border: 0;
    background: transparent;
    cursor: pointer;
    font: inherit;
  }

  .parcel-map-popup__close {
    margin: -0.625rem -0.625rem 0 0;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: var(--radius-full);
    color: var(--color-text-muted);
  }

  .parcel-map-popup__close:hover {
    color: var(--color-text);
  }

  .parcel-map-popup__close svg {
    box-sizing: content-box;
    width: 1rem;
    height: 1rem;
    padding: 0.375rem;
    border-radius: var(--radius-full);
  }

  .parcel-map-popup__close:hover svg {
    background: var(--color-surface-muted);
  }

  .parcel-map-popup__retry {
    border-radius: var(--radius-lg);
    color: var(--color-primary);
    text-decoration: underline;
  }

  .parcel-map-popup :is(button, a):focus-visible,
  .parcel-map-catalog:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: -0.1875rem;
  }

  .parcel-map-popup a:focus-visible {
    outline-offset: 0.125rem;
  }

  .parcel-map-popup__arrow {
    position: absolute;
    /* Keep the joining edge above the panel's backdrop stacking context. */
    z-index: 1;
    width: 0.75rem;
    height: 0.75rem;
    border: 1px solid var(--surface-glass-border);
    background: var(--surface-glass-arrow);
    pointer-events: none;
    transform: translateX(-50%) rotate(45deg);
  }

  .parcel-map-popup__arrow--down {
    bottom: -0.375rem;
    border-top: 0;
    border-left: 0;
  }

  .parcel-map-popup__arrow--up {
    top: -0.375rem;
    border-right: 0;
    border-bottom: 0;
  }

  .place-map__canvas :global(:is(a, button):focus-visible),
  .road-map-credit a:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
    box-shadow: 0 0 0 0.4375rem var(--color-surface);
  }

  .place-map__canvas :global(.ymaps3--map-copyrights_bottom) {
    anchor-name: --place-map-yandex-credit;
    /* Leave room on the right for the native button. */
    max-inline-size: calc(100% - 9rem);
    flex-direction: column;
    align-items: flex-start;
    row-gap: 2px;
  }

  .map-placeholder {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: center;
    background:
      linear-gradient(
        color-mix(in oklab, var(--color-border) 62%, transparent) 1px,
        transparent 1px
      ),
      linear-gradient(
        90deg,
        color-mix(in oklab, var(--color-border) 62%, transparent) 1px,
        transparent 1px
      ),
      var(--color-bg-soft);
    background-size: 2rem 2rem;
  }

  .map-placeholder--error {
    padding-inline: 1.25rem;
  }

  .map-error-panel {
    max-width: 24rem;
    padding: 1.25rem;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    text-align: center;
  }

  .map-error-title,
  .map-error-link {
    font-weight: 600;
  }

  .map-error-title {
    color: var(--color-text);
  }

  .map-error-link {
    display: inline-flex;
    margin-top: 0.5rem;
  }

  :global(.place-map-marker) {
    position: relative;
    display: grid;
    width: 2.75rem;
    height: 2.75rem;
    align-items: center;
    justify-items: center;
    border-radius: 999px;
    transform: translate(-50%, -50%);
    text-decoration: none;
  }

  :global(.place-map-marker[data-highlighted='true']::before) {
    position: absolute;
    inset: -0.3125rem;
    border: 0.1875rem solid var(--color-accent-text);
    border-radius: 999px;
    box-shadow: 0 0 0 0.1875rem var(--color-surface-raised);
    content: '';
    pointer-events: none;
  }

  :global(.place-map-marker[data-highlighted='true']) {
    z-index: 1;
  }

  :global(.place-map-marker[data-highlighted='true']::after) {
    position: absolute;
    top: -1.125rem;
    left: 50%;
    width: 0;
    height: 0;
    border-top: 0.625rem solid var(--color-accent-text);
    border-right: 0.4375rem solid transparent;
    border-left: 0.4375rem solid transparent;
    content: '';
    filter: drop-shadow(0 0.125rem 0 var(--color-surface-raised));
    pointer-events: none;
    transform: translateX(-50%);
    animation: place-map-highlight-arrow 0.7s ease-in-out infinite alternate;
  }

  :global(.place-map-marker[data-marker]) {
    width: 3rem;
    height: 3rem;
  }

  :global(.place-map-marker-point) {
    --ui-map-marker-size: 0.9375rem;
    --ui-map-marker-border: 0.1875rem solid var(--color-surface-raised);

    position: relative;
    display: block;
    width: var(--ui-map-marker-size);
    height: var(--ui-map-marker-size);
    flex: none;
    scale: var(--place-map-marker-scale, 1);
    transition:
      scale 0.15s ease,
      transform 0.15s ease;
  }

  :global(.place-map-marker-point-surface) {
    display: block;
    transition: filter 0.15s ease;
  }

  :global(.place-map-marker-graphic) {
    position: relative;
    display: block;
    width: 2rem;
    flex: none;
    scale: var(--place-map-marker-scale, 1);
    transition:
      scale 0.15s ease,
      transform 0.15s ease;
  }

  :global(.place-map-marker[data-marker='apple'] .place-map-marker-graphic) {
    width: 1.75rem;
  }

  :global(.place-map-marker[data-marker='construction'] .place-map-marker-graphic) {
    width: 1.3333rem;
  }

  :global(.place-map-marker-image) {
    --place-map-marker-state-filter: saturate(1);

    display: block;
    width: 100%;
    height: auto;
    filter: var(--place-map-marker-state-filter) drop-shadow(0 0 0.1rem oklch(100% 0 0 / 0.96))
      drop-shadow(0 0.25rem 0.35rem oklch(24% 0.04 145 / 0.4));
    transition: filter 0.15s ease;
    user-select: none;
  }

  :global(.place-map-marker:is(:hover, :focus-visible)) {
    outline: none;
  }

  :global(.place-map-marker:is(:hover, :focus-visible) .place-map-marker-point),
  :global(.place-map-marker:is(:hover, :focus-visible) .place-map-marker-graphic) {
    transform: scale(1.16);
  }

  :global(.place-map-marker:focus-visible) {
    box-shadow:
      0 0 0 0.125rem var(--color-surface),
      0 0 0 0.3125rem var(--color-focus),
      0 0 0 0.4375rem var(--color-surface);
  }

  :global(.place-map-marker[data-open='false'] .place-map-marker-point-surface) {
    filter: grayscale(1);
  }

  :global(.place-map-marker[data-open='false'] .place-map-marker-image) {
    --place-map-marker-state-filter: grayscale(1);
  }

  :global(.place-map-marker[data-status='planned'] .place-map-marker-point-surface) {
    border-style: dashed;
    opacity: 0.76;
  }

  :global(.place-map-marker[data-status='planned'] .place-map-marker-image) {
    opacity: 0.76;
  }

  :global(.place-map-marker[data-status='underConstruction'] .place-map-marker-point) {
    border-radius: 0.25rem;
  }

  :global(.place-map-cluster) {
    display: grid;
    width: max-content;
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0;
    place-items: center;
    border: 0;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    transform: translate(-50%, -50%);
  }

  :global(.place-map-cluster__count) {
    display: grid;
    min-width: 1.5rem;
    height: 1.5rem;
    padding-inline: 0.25rem;
    place-items: center;
    border: 1px solid oklch(59.4824% 0.035315 150.7586);
    border-radius: 0.4375rem;
    background: oklch(99.6683% 0.005372 95.0974);
    box-shadow: 0 1px 2px oklch(27.5613% 0.037221 150.0493 / 0.15);
    color: oklch(33.8878% 0.033172 157.7376);
    font-family: var(--font-body);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    animation: place-map-cluster-enter 0.16s ease-out;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      box-shadow 0.15s ease,
      transform 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.place-map-cluster:hover .place-map-cluster__count) {
      border-color: var(--color-primary-hover);
      background: var(--color-primary-soft);
      transform: scale(1.08);
    }
  }

  .place-map__canvas :global(.place-map-cluster:focus-visible) {
    outline: none;
    box-shadow: none;
  }

  :global(.place-map-cluster:focus-visible .place-map-cluster__count) {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
    box-shadow: 0 0 0 0.4375rem var(--color-surface);
    transform: scale(1.08);
  }

  :global(.place-map-cluster:active .place-map-cluster__count) {
    transform: scale(0.96);
  }

  @keyframes place-map-cluster-enter {
    from {
      opacity: 0;
      transform: scale(0.72);
    }
  }

  @keyframes place-map-highlight-arrow {
    to {
      transform: translate(-50%, 0.25rem);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.place-map-marker-point),
    :global(.place-map-marker-point-surface),
    :global(.place-map-marker-graphic),
    :global(.place-map-marker-image),
    :global(.place-map-marker[data-highlighted='true']::after),
    :global(.place-map-cluster__count) {
      animation: none;
      transition: none;
    }

    :global(.place-map-cluster:is(:hover, :focus-visible, :active) .place-map-cluster__count) {
      transform: none;
    }
  }
</style>
