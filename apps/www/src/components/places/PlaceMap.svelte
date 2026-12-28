<script lang="ts">
  import type { Feature } from '@yandex/ymaps3-clusterer';
  import { onMount, tick } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap } from 'svelte/reactivity';

  import { createEditorialMapObjects } from '@/components/maps/editorial-map';
  import type { EditorialFeatureCollection } from '@/lib/geometry/editorial-types';
  import type { MapSelectionSetPublicDto } from '@/lib/map-selection-sets/public-types';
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
  import { isPlaceLayerVisible } from '@/lib/places/map-layers';
  import type { PlaceMapItem, PlaceMapProps } from '@/lib/places/map-types';
  import { placeUrl } from '@/lib/places/routes';
  import { PLACE_MAP_LAYERS, type PlaceMapLayer } from '@/lib/places/schema';
  import { OSM_SOURCE } from '@/lib/roads/osm';
  import { withBase } from '@/lib/site';
  import { createYandexMap } from '@/lib/yandex-maps/create-map';
  import { createOpenMapsControl } from '@/lib/yandex-maps/open-maps-control';
  import {
    installYandexMapsRuntimeHeadPersistence,
    loadYandexMaps,
    waitForStableLayout
  } from '@/lib/yandex-maps/runtime';

  import { formatParcelArea, parcelCardPath } from './parcel-card';
  import type { ParcelLayer, ParcelMapItem, ParcelMapPayload } from './parcel-layer-types';
  import ParcelMapPopup from './ParcelMapPopup.svelte';

  import './place-marker-badge.css';
  import './parcel-label.css';
  import './place-map-markers.css';
  import { createMapCamera } from './place-map-camera';
  import type { LoadedPlaceMapLayer, PlaceMapLayerLoad } from './place-map-data-types';
  import {
    fromPublicEditorialGeometry,
    getInitialPlaceLocation,
    getMarkerScale,
    getPaddedBounds,
    getPlaceBounds,
    getSelectionSetBounds
  } from './place-map-geometry';
  import { createPlaceMarkers } from './place-map-markers';
  import {
    getInitialMapRequest,
    getUrlWithoutPlaceHighlight,
    getUrlWithoutSelectionSet,
    PLACE_HIGHLIGHT_QUERY_PARAM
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
    showGeometryByDefault: place.showGeometryByDefault,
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
    if (!response.ok) {
      throw new Error('Не удалось загрузить данные карты');
    }
    return response.json();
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

    if (!url) {
      return;
    }

    window.history.replaceState(window.history.state, '', url);
  };

  let mapContainer: HTMLDivElement | undefined = $state(undefined);
  let map: ymaps3.YMap | undefined;
  let markers: ReturnType<typeof createPlaceMarkers> | undefined;
  const refreshVisibleMarkers = (): void => markers?.refreshVisibleMarkers();
  let mapListener: ymaps3.YMapListener | undefined;
  let setGeometryObjects: (ymaps3.YMapFeature | ymaps3.YMapMarker)[] = [];
  let mapReady = $state(false);
  let error = $state<'parcel' | 'place'>();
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
    if (!currentMap) {
      return;
    }
    const existing = roadFeatures.get(layer);
    if (!roads) {
      if (!existing) {
        return;
      }
      for (const feature of existing) {
        currentMap.removeChild(feature);
      }
      roadFeatures.delete(layer);
      return;
    }
    if (existing) {
      return;
    }

    const features: ymaps3.YMapFeature[] = [];
    for (const { key, stroke } of ROAD_SURFACES) {
      const lines = roads[key];
      if (!lines.length) {
        continue;
      }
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
    if (features.length) {
      roadFeatures.set(layer, features);
    }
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
  let popup: ReturnType<typeof ParcelMapPopup> | undefined;
  const findParcel = (data: ParcelMapPayload, code: string) =>
    data.find((item) => item.code === code || item.aliases?.includes(code));
  let fallbackParcel = $state.raw<ParcelMapItem>();
  let closeParcel = $state<(restoreFocus?: boolean) => void>(() => {});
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
        if (disposed) {
          return;
        }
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

  const clearSetGeometry = (): void => {
    for (const object of setGeometryObjects) {
      map?.removeChild(object);
    }
    setGeometryObjects = [];
  };

  const clearMap = (): void => {
    markers?.destroy();
    markers = undefined;
    clearSetGeometry();
    if (map) {
      for (const features of roadFeatures.values()) {
        for (const feature of features) {
          map.removeChild(feature);
        }
      }
      if (mapListener) {
        map.removeChild(mapListener);
      }
      map.destroy();
    }

    mapListener = undefined;
    roadFeatures.clear();
    mapContainer?.style.removeProperty('--place-map-marker-scale');
    map = undefined;
    schemeLayer = undefined;
    mapReady = false;
  };

  onMount(() => {
    const events = new AbortController();
    const { signal } = events;
    let parcelLayer: ParcelLayer | undefined;
    let focusSource: HTMLButtonElement | undefined;
    let selectedParcelCode: string | undefined;
    let focusingDirectLink = false;
    let selectedThisGesture = false;
    let pointerStart: { readonly x: number; readonly y: number } | undefined;
    let pointerMoved = false;
    const initialUrl = new URL(window.location.href);
    const request = getInitialMapRequest(initialUrl.searchParams);
    const {
      layers: initialLayers,
      parcelCode: requestedParcelCode,
      highlight: requestedSlug
    } = request;
    let pendingHighlight = requestedSlug;
    let highlightedPlace: PlaceMapItem | undefined;
    let pendingParcelCode: string | undefined;
    requestedSet = request.setId;
    enabledPlaceLayers = PLACE_MAP_LAYERS.filter((layer) => initialLayers.includes(layer));
    const camera = createMapCamera(request, () =>
      Boolean(
        requestedSet ||
        pendingHighlight ||
        highlightedPlace ||
        selectedParcelCode ||
        pendingParcelCode
      )
    );
    const { cancelInitialFit } = camera;
    const getCurrentPlaceLocation = (): ymaps3.YMapLocationRequest => {
      const bounds =
        initialBounds ?? getPlaceBounds(places.filter((place) => isPlaceLayerVisible(place)));
      return camera.useFixedInitialZoom ? getInitialPlaceLocation(bounds) : { bounds, duration: 0 };
    };
    let activeSet: MapSelectionSetPublicDto | undefined;
    let setGeometry: EditorialFeatureCollection | undefined;
    const disabledSetParts = new Set<ParcelPart>();
    const disabledPlaceLayers = new Set<PlaceMapLayer>();
    const placeLayerLoads = new Map<PlaceMapLayer, PlaceMapLayerLoad>();
    const placeLayersBySlug = new Map<string, PlaceMapLayer>();
    const setPlaceLayer = (layer: PlaceMapLayer, enabled: boolean): void => {
      if (enabled === enabledPlaceLayers.includes(layer)) {
        return;
      }
      enabledPlaceLayers = enabled
        ? [...enabledPlaceLayers, layer]
        : enabledPlaceLayers.filter((candidate) => candidate !== layer);
    };
    const getIndexedLayer = (slug: string): PlaceMapLayer | undefined =>
      placeLayersBySlug.get(slug) ?? places.find((place) => place.slug === slug)?.mapLayer;
    const readyParcelParts = new Set<ParcelPart>();
    const syncSetPlaces = (): void => markers?.syncSetPlaces(activeSet?.places ?? []);
    const fitSelectionSet = (): void => {
      if (!activeSet || !map) {
        return;
      }
      const setPlaces = new Set(activeSet.places);
      const setMembers = places.filter(
        (place) => setPlaces.has(place.slug) && isPlaceVisible(place)
      );
      if (setMembers.length !== setPlaces.size) {
        return;
      }
      const parts = new Set(
        activeSet.parcels.map((code) => code.slice(0, 3).toLowerCase() as ParcelPart)
      );
      if ([...parts].some((part) => !readyParcelParts.has(part) || !selectedParts.includes(part))) {
        return;
      }
      const members = [...parts]
        .flatMap((part) => parcelData.get(part) ?? [])
        .filter((item) => activeSet?.parcels.includes(item.code));
      if (members.length !== activeSet.parcels.length) {
        setError = 'Не удалось показать весь набор.';
        return;
      }
      const bounds = camera.fitWhenReady('set', () =>
        getSelectionSetBounds(members, setMembers, setGeometry)
      );
      if (!bounds) {
        return;
      }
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
      cancelInitialFit();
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
    const removeParcelQuery = (code?: string): void => {
      const url = getUrlWithoutParcel(window.location.href, code);
      if (url) {
        window.history.replaceState(window.history.state, '', url);
      }
    };
    const onParcelSelection = (item?: ParcelMapItem, source?: HTMLButtonElement): void => {
      if (signal.aborted) {
        return;
      }
      if (!item) {
        const previousCode = selectedParcelCode;
        selectedParcelCode = undefined;
        focusSource = undefined;
        popup?.clear();
        removeParcelQuery(previousCode);
        return;
      }
      selectedThisGesture = true;
      if (!focusingDirectLink) {
        cancelInitialFit();
      }
      if (!focusingDirectLink && pendingParcelCode) {
        pendingParcelCode = undefined;
        pendingParcelPart = undefined;
      }
      if (new URL(window.location.href).searchParams.get(PARCEL_QUERY_PARAM) !== item.code) {
        window.history.replaceState(
          window.history.state,
          '',
          getUrlWithParcel(window.location.href, item.code)
        );
      }
      if (selectedParcelCode !== item.code) {
        selectedParcelCode = item.code;
        focusSource = source;
        if (map) {
          popup?.show(item, map);
        } else {
          popup?.clear();
        }
      }
      if (source) {
        focusSource = source;
        void tick().then(() => {
          if (!signal.aborted && selectedParcelCode === item.code && focusSource === source) {
            popup?.focusClose();
          }
        });
      }
    };
    closeParcel = (restoreFocus = false): void => {
      const source = focusSource;
      parcelLayer?.clearSelection();
      if (!restoreFocus) {
        return;
      }
      if (source?.isConnected && mapContainer?.contains(source)) {
        source.focus({ preventScroll: true });
      } else {
        mapContainer?.focus({ preventScroll: true });
      }
    };
    const clearSelectedParcel = () => {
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
      ) {
        pointerMoved = true;
      }
    };
    mapContainer?.addEventListener('pointerdown', onPointerDown, { signal });
    mapContainer?.addEventListener('pointermove', onPointerMove, { signal });
    mapContainer?.addEventListener('wheel', cancelInitialFit, {
      signal,
      passive: true
    });
    mapContainer?.addEventListener('keydown', cancelInitialFit, { signal });
    const closeLayersOutside = (event: PointerEvent): void => {
      if (!layersControl?.contains(event.target as Node)) {
        layersOpen = false;
      }
    };
    const closeLayersOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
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
        !selectedParcelCode ||
        (event.target instanceof Element && event.target.closest('[role="dialog"]'))
      ) {
        return;
      }
      if (
        event.target !== document &&
        event.target !== document.body &&
        !mapRoot?.contains(event.target as Node)
      ) {
        return;
      }
      const restore = Boolean(popup?.contains(event.target as Node) || focusSource);
      closeParcel(restore);
      event.preventDefault();
    };
    document.addEventListener('pointerdown', closeLayersOutside, { signal });
    document.addEventListener('keydown', closeLayersOnEscape, { signal });
    const parcelRevisions = new Map<ParcelPart, number>();
    const parcelData = new Map<ParcelPart, ParcelMapPayload>();
    const parcelRequests = new Map<ParcelPart, Promise<ParcelMapPayload>>();
    let pendingParcelPart: ParcelPart | undefined;
    let retainUnknownParcelPart = false;
    const parcelCode = requestedParcelCode?.toUpperCase();
    const loadParcelData = async (part: ParcelPart): Promise<ParcelMapPayload> => {
      const cached = parcelData.get(part);
      if (cached) {
        return cached;
      }
      let pending = parcelRequests.get(part);
      if (!pending) {
        pending = (async () => {
          const response = await fetch(`/map/data/parcels/${part}.json`);
          if (!response.ok) {
            throw new Error('Не удалось загрузить участки');
          }
          const data: unknown = await response.json();
          if (!Array.isArray(data)) {
            throw new Error('Неверный формат данных участков');
          }
          return data as ParcelMapPayload;
        })();
        parcelRequests.set(part, pending);
        void pending.then(
          () => parcelRequests.delete(part),
          () => parcelRequests.delete(part)
        );
      }
      const data = await pending;
      if (!signal.aborted) {
        parcelData.set(part, data);
      }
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
        !signal.aborted && parcelRevisions.get(part) === revision && selectedParts.includes(part);
      try {
        if (!map || !mapContainer) {
          return;
        }
        const data = await loadParcelData(part);
        if (!stillSelected() || !map || !mapContainer) {
          return;
        }
        const focusCode = pendingParcelCode && pendingParcelPart === part ? code : undefined;
        const canonical = focusCode ? findParcel(data, focusCode)?.code : undefined;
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
          if (!stillSelected() || !map || !mapContainer) {
            return;
          }
          if (!parcelLayer) {
            parcelLayer = createParcelLayer(
              map,
              window.ymaps3,
              mapContainer,
              onParcelSelection,
              getMapZoomDuration,
              () => cameraMargin,
              (failed) => {
                if (requestedSet && activeSet) {
                  outlineError = failed;
                }
              }
            );
          }
          parcelLayer.setMembership(activeSet?.parcels ?? [], activeSet?.outline);
        }
        parcelLayer.enable(part, data);
        readyParcelParts.add(part);
        parcelLayer.updateViewport(map.zoom, map.bounds);
        const bounds = camera.fitWhenReady(part, () => getSelectionSetBounds(data, []));
        if (bounds) {
          map.update({ location: { bounds, duration: 0 }, margin: updateCameraMargin() });
        }
        fitSelectionSet();
        if (canonical && pendingParcelCode) {
          if (
            new URL(window.location.href).searchParams.get(PARCEL_QUERY_PARAM) !== pendingParcelCode
          ) {
            return;
          }
          focusingDirectLink = true;
          try {
            if (!parcelLayer.focus(canonical)) {
              throw new Error('Номер найден, но контур участка недоступен');
            }
          } finally {
            focusingDirectLink = false;
          }
          camera.parcelFocused();
          pendingParcelCode = undefined;
          pendingParcelPart = undefined;
        }
      } catch (reason) {
        if (!stillSelected()) {
          return;
        }
        parcelLayer?.disable(part, false);
        readyParcelParts.delete(part);
        parcelData.delete(part);
        console.error('Parcel layer error:', reason);
        failedParts = failedParts.includes(part) ? failedParts : [...failedParts, part];
        setParcelPart(part, false);
      }
    };
    toggleParcelPart = (part: ParcelPart, checked: boolean): void => {
      camera.toggleLayer(part, checked);
      if (!checked) {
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
      if (checked && pendingParcelPart && selectedParts.includes(pendingParcelPart)) {
        retainUnknownParcelPart = true;
      }
      for (const part of PARCEL_PARTS) {
        if (selectedParts.includes(part) !== checked) {
          toggleParcelPart(part, checked);
        }
      }
    };
    let highlightTimer: number | undefined;
    let highlightLayer: PlaceMapLayer | undefined;

    const clearPlaceHighlight = (): void => {
      if (highlightTimer !== undefined) {
        window.clearTimeout(highlightTimer);
      }
      highlightTimer = undefined;
      if (!highlightedPlace) {
        return;
      }
      const place = highlightedPlace;
      markers?.highlight(place, false);
      highlightedPlace = undefined;
      removeHighlightQuery(place.slug);
    };

    const fitVisiblePlaceLayer = (layer: PlaceMapLayer): void => {
      if (!map) {
        return;
      }
      const bounds = camera.fitWhenReady(layer, () => {
        if (!places.some((place) => place.mapLayer === layer && isPlaceVisible(place))) {
          return;
        }
        const visiblePlaces = places.filter(isPlaceVisible).map((place) => ({
          ...place,
          geometry: markers?.isGeometryVisible(place.slug) ? place.geometry : undefined
        }));
        const visibleParcels = selectedParts
          .filter((part) => readyParcelParts.has(part))
          .flatMap((part) => parcelData.get(part) ?? []);
        return getSelectionSetBounds(visibleParcels, visiblePlaces);
      });
      if (!bounds) {
        return;
      }
      markers?.cancelFocus();
      map.update({ location: { bounds, duration: 0 }, margin: updateCameraMargin() });
    };

    const startPlaceHighlight = (place: PlaceMapItem): void => {
      if (!markers?.highlight(place, true)) {
        highlightedPlace = undefined;
        removeHighlightQuery(place.slug);
        return;
      }

      focusPlace(place, getMapZoomDuration());
      highlightTimer = window.setTimeout(clearPlaceHighlight, HIGHLIGHT_DURATION_MS);
    };

    const resolvePlaceHighlight = (): void => {
      if (!pendingHighlight) {
        return;
      }
      const slug = pendingHighlight;
      pendingHighlight = undefined;
      if (new URL(window.location.href).searchParams.get(PLACE_HIGHLIGHT_QUERY_PARAM) !== slug) {
        return;
      }
      const place = places.find((candidate) => candidate.slug === slug);
      if (!place || !isPlaceVisible(place)) {
        removeHighlightQuery(slug);
        return;
      }
      highlightedPlace = place;
      startPlaceHighlight(place);
    };

    const applyPlaceLayer = (layer: PlaceMapLayer, loaded?: LoadedPlaceMapLayer): void => {
      if (!enabledPlaceLayers.includes(layer)) {
        return;
      }
      const added = places.some((place) => place.mapLayer === layer) ? undefined : loaded?.places;
      if (added) {
        places = [...places, ...added];
      }
      markers?.syncLayers(activeSet?.places ?? [], added);
      syncRoads(layer, loaded?.roads);
      if (layer === highlightLayer) {
        resolvePlaceHighlight();
      }
      fitVisiblePlaceLayer(layer);
      fitSelectionSet();
    };

    const enablePlaceLayer = (layer: PlaceMapLayer): void => {
      const load = placeLayerLoads.get(layer);
      if (disabledPlaceLayers.has(layer) || load?.status === 'failed') {
        return;
      }
      setPlaceLayer(layer, true);
      if (!dataUrl || load?.status === 'loaded') {
        applyPlaceLayer(layer, load?.status === 'loaded' ? load : undefined);
        return;
      }
      if (load?.status === 'pending') {
        return;
      }
      placeLayerLoads.set(layer, { status: 'pending' });
      void (async () => {
        try {
          const data = await fetchMapData(withBase(`/map/data/layers/${layer}.json`));
          if (signal.aborted) {
            return;
          }
          const payload = data as PlaceMapLayerPayloadDto;
          const loaded: LoadedPlaceMapLayer = {
            status: 'loaded',
            places: payload.places.map(toPlaceMapItem),
            roads: payload.roads
          };
          placeLayerLoads.set(layer, loaded);
          applyPlaceLayer(layer, loaded);
        } catch (reason) {
          if (signal.aborted) {
            return;
          }
          if (!enabledPlaceLayers.includes(layer)) {
            placeLayerLoads.delete(layer);
            return;
          }
          console.error('Place layer error:', layer, reason);
          placeLayerLoads.set(layer, { status: 'failed' });
          setPlaceLayer(layer, false);
          camera.cancelLayerFit(layer);
          if (layer === highlightLayer) {
            resolvePlaceHighlight();
          }
        }
      })();
    };

    togglePlaceLayer = (layer, checked): void => {
      if (checked && enabledPlaceLayers.includes(layer)) {
        return;
      }
      camera.toggleLayer(layer, checked);
      if (checked) {
        disabledPlaceLayers.delete(layer);
        if (placeLayerLoads.get(layer)?.status === 'failed') {
          placeLayerLoads.delete(layer);
        }
        enablePlaceLayer(layer);
        return;
      }
      setPlaceLayer(layer, false);
      disabledPlaceLayers.add(layer);
      markers?.cancelFocus();
      if (layer === highlightLayer) {
        resolvePlaceHighlight();
      }
      if (highlightedPlace?.mapLayer === layer) {
        clearPlaceHighlight();
      }
      syncRoads(layer);
      markers?.syncLayers(activeSet?.places ?? []);
    };

    installYandexMapsRuntimeHeadPersistence();

    refreshMapLayout = (): void => {
      if (signal.aborted) {
        return;
      }

      popup?.positionPopup();
      if (!camera.shouldRefitOnResize(Boolean(selectedParcelCode))) {
        return;
      }

      if (highlightedPlace) {
        focusPlace(highlightedPlace, 0);
        return;
      }

      map?.update?.({ location: getCurrentPlaceLocation(), margin: updateCameraMargin() });
    };

    const dispose = (): void => {
      if (signal.aborted) {
        return;
      }
      events.abort();
      refreshMapLayout = undefined;
      if (highlightTimer !== undefined) {
        window.clearTimeout(highlightTimer);
      }
      parcelLayer?.destroy();
      popup?.clear();
      clearMap();
    };

    void (async () => {
      try {
        const sdkRequest = loadYandexMaps();
        const baseRequest = dataUrl
          ? fetchMapData(dataUrl).then((payload) => payload as PlaceMapBasePayloadDto)
          : undefined;
        const objectsRequest = Promise.all([
          baseRequest,
          // The module extends SDK classes at evaluation time.
          sdkRequest.then(() => {
            if (signal.aborted) {
              return;
            }
            return import('@yandex/ymaps3-clusterer');
          })
        ]);
        const basemapRequest = (async () => {
          await sdkRequest;
          if (signal.aborted || !mapContainer) {
            return;
          }
          const ymaps3 = window.ymaps3;
          if (!ymaps3) {
            throw new Error('Yandex Maps API недоступен');
          }
          const created = createYandexMap(
            ymaps3,
            mapContainer,
            {
              location: getCurrentPlaceLocation(),
              margin: updateCameraMargin(),
              behaviors: mapBehaviors()
            },
            {
              layers: {
                ground: { zIndex: 0 },
                buildings: { zIndex: 1 },
                icons: { visible: false, zIndex: 2 },
                labels: { zIndex: 3 }
              }
            }
          );
          map = created.map;
          schemeLayer = created.schemeLayer;
          // The SDK creates the logo link with a background image and no text.
          mapContainer
            .querySelector(
              'a.ymaps3--map-copyrights__logo:empty:not([aria-label], [aria-labelledby], [title])'
            )
            ?.setAttribute('aria-label', 'Яндекс Карты');
        })();
        // Observe both branches immediately, including failures before SDK/layout readiness.
        const [, [base, clusterer]] = await Promise.all([basemapRequest, objectsRequest]);
        if (signal.aborted || !map || !mapContainer || !clusterer) {
          return;
        }

        if (base) {
          places = base.places.map(toPlaceMapItem);
          for (const layer of PLACE_MAP_LAYERS) {
            for (const slug of base.placeLayers?.[layer] ?? []) {
              placeLayersBySlug.set(slug, layer);
            }
          }
        }
        highlightLayer = pendingHighlight ? getIndexedLayer(pendingHighlight) : undefined;
        if (highlightLayer) {
          setPlaceLayer(highlightLayer, true);
        }
        if (
          !requestedParcelCode &&
          initialUrl.searchParams.has(PLACE_HIGHLIGHT_QUERY_PARAM) &&
          !pendingHighlight
        ) {
          removeHighlightQuery(requestedSlug);
        }
        const ymaps3 = window.ymaps3;
        const { YMapListener } = ymaps3;
        markers = createPlaceMarkers({
          maps: ymaps3,
          map,
          mapContainer,
          clusterer,
          places,
          isPlaceVisible,
          clearSelectedParcel,
          zoomToCluster,
          maxZoom: PLACE_FOCUS_ZOOM - 1,
          signal
        });
        mapListener = new YMapListener({
          onUpdate: ({ location }) => {
            updateMarkerScale(location.zoom);
            parcelLayer?.updateViewport(location.zoom, location.bounds);
            popup?.schedulePopupPosition();
          },
          onResize: () => {
            if (map) {
              parcelLayer?.updateViewport(map.zoom, map.bounds);
            }
            popup?.schedulePopupPosition();
          },
          onClick: (object) => {
            if (!object && !pointerMoved && !selectedThisGesture) {
              clearSelectedParcel();
            }
            pointerStart = undefined;
            selectedThisGesture = false;
          }
        });
        map.addChild(mapListener);
        map.addChild(markers.entity);
        updateMarkerScale(map.zoom);

        if (!highlightLayer || !dataUrl) {
          resolvePlaceHighlight();
        }
        mapReady = true;
        if (dataUrl) {
          for (const layer of enabledPlaceLayers) {
            enablePlaceLayer(layer);
          }
        }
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
          if (initialLayers.includes(part) && part !== pendingParcelPart) {
            void enableParcelPart(part);
          }
        }
        const setId = requestedSet;
        if (setId) {
          void (async () => {
            try {
              if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(setId)) {
                throw new Error('Invalid set id');
              }
              const response = await fetch(
                `/map/data/selection-sets/${encodeURIComponent(setId)}.json`
              );
              if (!response.ok) {
                throw new Error('Set unavailable');
              }
              const definition = (await response.json()) as MapSelectionSetPublicDto;
              if (signal.aborted || requestedSet !== setId) {
                return;
              }
              if (
                definition.id !== setId ||
                !Array.isArray(definition.parcels) ||
                !Array.isArray(definition.places) ||
                typeof definition.outline !== 'boolean'
              ) {
                throw new Error('Invalid set data');
              }
              const memberLayers = new Set<PlaceMapLayer>();
              for (const slug of definition.places) {
                const layer = getIndexedLayer(slug);
                if (layer) {
                  memberLayers.add(layer);
                } else if (!places.some((place) => place.slug === slug)) {
                  throw new Error('Missing set place');
                }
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
              for (const layer of memberLayers) {
                enablePlaceLayer(layer);
              }
              syncSetPlaces();
              parcelLayer?.setMembership(definition.parcels, definition.outline);
              const parts = new Set(
                definition.parcels.map((code) => code.slice(0, 3).toLowerCase() as ParcelPart)
              );
              for (const part of parts) {
                if (disabledSetParts.has(part)) {
                  continue;
                }
                if (!PARCEL_PARTS.includes(part)) {
                  throw new Error('Unknown set part');
                }
                if (!selectedParts.includes(part)) {
                  void enableParcelPart(part);
                }
              }
              fitSelectionSet();
            } catch (reason) {
              if (signal.aborted || requestedSet !== setId) {
                return;
              }
              setGeometry = undefined;
              clearSetGeometry();
              console.error('Selection set error:', reason);
              setError = 'Не удалось показать набор.';
            }
          })();
        }
        const currentMap = map;
        const control = await createOpenMapsControl(ymaps3, 'bottom right');
        if (signal.aborted || map !== currentMap) {
          return;
        }
        map.addChild(control);
      } catch (reason) {
        if (signal.aborted) {
          return;
        }
        console.error('Places map setup error:', reason);
        dispose();
        removeHighlightQuery(highlightedPlace?.slug ?? requestedSlug);
        highlightedPlace = undefined;
        const code = new URL(window.location.href).searchParams
          .get(PARCEL_QUERY_PARAM)
          ?.toUpperCase();
        if (code && PARCEL_CODE.test(code)) {
          error = 'parcel';
          const part = code.slice(0, 3).toLowerCase() as ParcelPart;
          const data = await loadParcelData(part).catch(() => []);
          fallbackParcel = findParcel(data, code);
        } else {
          error = 'place';
        }
      }
    })();

    return dispose;
  });
</script>

<svelte:window onfocus={refreshVisibleMarkers} onpageshow={refreshVisibleMarkers} />
<svelte:document onvisibilitychange={refreshVisibleMarkers} />

<div bind:this={mapRoot} data-testid="place-map" class="place-map">
  {#if error}
    <div class="map-placeholder map-placeholder--error" role="status">
      <div class="map-error-panel">
        <p class="map-error-title">Карта сейчас недоступна</p>
        {#if fallbackParcel}
          <p>
            {PARCEL_PART_NAMES[fallbackParcel.part]}{fallbackParcel.area
              ? `, ${formatParcelArea(fallbackParcel.area)}`
              : ''}
          </p>
          <a href={parcelCardPath(fallbackParcel)} class="site-text-link map-error-link">
            Карточка участка {fallbackParcel.code}
          </a>
        {:else if error === 'place' && errorPlace}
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
  <ParcelMapPopup
    bind:this={popup}
    {mapContainer}
    partNames={PARCEL_PART_NAMES}
    onclose={() => closeParcel(true)}
  />
  {#if !error}
    <div class="parcel-map-controls">
      {#if requestedSet}
        <button type="button" class="parcel-map-clear-set" onclick={clearSet}>Снять набор</button>
        {#if setError || outlineError}
          <p class="parcel-map-set-error" role="alert">
            {setError ?? 'Не удалось показать общую обводку.'}
          </p>
        {/if}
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
            {const area = $derived(
              part === 'shf' ? forest : part === 'shv' ? village : part === 'shp' ? park : river
            )}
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
                aria-describedby={
                  failedParts.includes(part) ? `parcel-map-error-${part}` : undefined
                }
                onchange={(event) => toggleParcelPart(part, event.currentTarget.checked)}
              />
              {#if area}
                {@render area()}
              {:else}
                {PARCEL_PART_NAMES[part]}
              {/if}
              {#if failedParts.includes(part)}
                <span class="parcel-map-error-icon" aria-hidden="true">!</span>
              {/if}
            </label>
            {#if failedParts.includes(part)}
              <span id={`parcel-map-error-${part}`} class="ui-visually-hidden">
                Не удалось показать участки.
              </span>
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
        <span class="ui-visually-hidden" role="alert">
          Не удалось показать участки: {PARCEL_PART_NAMES[part]}.
        </span>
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

  .parcel-map-layer:has(input:focus-visible) {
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

  .parcel-map-catalog:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: -0.1875rem;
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

  .place-map__canvas :global(.place-map-cluster:focus-visible) {
    outline: none;
    box-shadow: none;
  }
</style>
