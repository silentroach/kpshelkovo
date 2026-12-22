import type { YMapFeature, YMapMarker } from '@yandex/ymaps3-types';

import type { PlaceMapItem } from '@/lib/places/map-types';
import { getPlaceMarkerState } from '@/lib/places/place-marker-state';

import { PLACE_MARKER_IMAGES } from './marker-images';
import { createPlaceClusters } from './place-map-clusters';
import { createMapFeatures, createPlaceGeometryObjects } from './place-map-geometry';
import type { PlaceMarkerOptions } from './place-map-marker-types';

const supportsGeometryHover = (): boolean =>
  window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

const updateMarkerContent = (place: PlaceMapItem, link: HTMLAnchorElement, now: Date): boolean => {
  const { closure, closingTime, hasOpeningHours } = getPlaceMarkerState(
    place.openingHours,
    place.availability,
    place.closure,
    now
  );

  const open = hasOpeningHours ? String(Boolean(closingTime)) : undefined;
  if (open !== undefined) {
    if (link.dataset.open !== open) {
      link.dataset.open = open;
    }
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
  if (link.getAttribute('aria-label') !== label) {
    link.setAttribute('aria-label', label);
  }
  const title =
    place.status === 'underConstruction' && !closure
      ? place.name
      : `${place.name}${status}${openingStatus ? `\n${openingStatus}` : ''}`;
  if (link.title !== title) {
    link.title = title;
  }

  const badgeKind = closure ? 'closed' : hasOpeningHours ? 'hours' : undefined;
  const badge = link.querySelector('.place-marker-badge');
  if (badgeKind) {
    const badgeClass = `place-marker-badge place-marker-badge--${badgeKind}`;
    if (badge) {
      if (badge.className !== badgeClass) {
        badge.className = badgeClass;
      }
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

export function createPlaceMarkers({
  map,
  maps,
  mapContainer,
  clusterer,
  places,
  isPlaceVisible,
  clearSelectedParcel,
  zoomToCluster,
  maxZoom,
  signal
}: PlaceMarkerOptions) {
  const mapEditorialObjects = new Map<string, readonly (YMapFeature | YMapMarker)[]>();

  const markerContents = new Map<string, readonly [PlaceMapItem, HTMLAnchorElement]>();
  const getMarker = (slug: string) => markerContents.get(slug)?.[1];
  let markerHoursTimer: number | undefined;
  let markerClosureTimer: number | undefined;
  const markerHoveredGeometry = new Set<string>();
  const focusedGeometry = new Set<string>();
  const highlightedGeometry = new Set<string>();
  const setPlaces = new Set<string>();
  const setMarkers = new Map<string, YMapMarker>();
  const visibleGeometry = new Set<string>();
  const updateGeometryVisibility = (place: PlaceMapItem): void => {
    const objects = mapEditorialObjects.get(place.slug);
    if (!objects?.length) {
      return;
    }

    const show =
      isPlaceVisible(place) &&
      (place.showGeometryByDefault ||
        markerHoveredGeometry.has(place.slug) ||
        focusedGeometry.has(place.slug) ||
        highlightedGeometry.has(place.slug) ||
        setPlaces.has(place.slug));
    if (show === visibleGeometry.has(place.slug)) {
      return;
    }
    for (const object of objects) {
      if (show) {
        map.addChild(object);
      } else {
        map.removeChild(object);
      }
    }
    if (show) {
      visibleGeometry.add(place.slug);
    } else {
      visibleGeometry.delete(place.slug);
    }
  };

  const setGeometryState = (place: PlaceMapItem, states: Set<string>, active: boolean): void => {
    if (!mapEditorialObjects.has(place.slug)) {
      return;
    }
    if (active) {
      states.add(place.slug);
    } else {
      states.delete(place.slug);
    }
    updateGeometryVisibility(place);
  };

  const refreshMarkerContents = (): void => {
    const now = new Date();
    const timestamp = now.getTime();
    let hasOpeningHours = false;
    let nextClosure = Infinity;

    for (const [place, link] of markerContents.values()) {
      if (!isPlaceVisible(place)) {
        continue;
      }
      if (updateMarkerContent(place, link, now)) {
        hasOpeningHours = true;
      }
      const change = place.closure?.changes?.find(({ at }) => at > timestamp);
      if (change) {
        nextClosure = Math.min(nextClosure, change.at);
      }
    }

    if (hasOpeningHours && markerHoursTimer === undefined) {
      markerHoursTimer = window.setInterval(refreshMarkerContents, 60_000);
    } else if (!hasOpeningHours && markerHoursTimer !== undefined) {
      window.clearInterval(markerHoursTimer);
      markerHoursTimer = undefined;
    }

    if (markerClosureTimer !== undefined) {
      window.clearTimeout(markerClosureTimer);
    }
    markerClosureTimer = Number.isFinite(nextClosure)
      ? window.setTimeout(refreshMarkerContents, Math.max(0, nextClosure - Date.now()))
      : undefined;
  };

  const refreshVisibleMarkers = (): void => {
    if (document.visibilityState === 'visible') {
      refreshMarkerContents();
    }
  };

  const createMarkerContent = (place: PlaceMapItem): HTMLAnchorElement => {
    const link = document.createElement('a');
    const visual = document.createElement('span');
    const options = { signal };

    link.className = 'place-map-marker';
    link.href = place.url;
    link.dataset.status = place.status;
    link.addEventListener(
      'click',
      (event) => {
        event.stopPropagation();
        clearSelectedParcel();
      },
      options
    );
    link.addEventListener(
      'mouseenter',
      () => {
        if (supportsGeometryHover()) {
          setGeometryState(place, markerHoveredGeometry, true);
        }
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
        if (event.key !== ' ') {
          return;
        }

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

  const registerPlaces = (items: readonly PlaceMapItem[]): void => {
    for (const place of items) {
      markerContents.set(place.slug, [place, createMarkerContent(place)]);
      if (!place.geometry) {
        continue;
      }
      mapEditorialObjects.set(
        place.slug,
        createPlaceGeometryObjects(maps, place.geometry, place.marker)
      );
      updateGeometryVisibility(place);
    }
  };

  signal.addEventListener(
    'abort',
    () => {
      if (markerHoursTimer !== undefined) {
        window.clearInterval(markerHoursTimer);
      }
      if (markerClosureTimer !== undefined) {
        window.clearTimeout(markerClosureTimer);
      }
    },
    { once: true }
  );
  registerPlaces(places);
  refreshMarkerContents();
  const clusters = createPlaceClusters({
    maps,
    clusterer,
    mapContainer,
    features: createMapFeatures(places.filter(isPlaceVisible)),
    maxZoom,
    getMarker,
    onVisibleMarkers: (visibleMarkers) => {
      for (const [place] of markerContents.values()) {
        if (setPlaces.has(place.slug)) {
          continue;
        }
        if (visibleMarkers.has(place.slug)) {
          continue;
        }
        setGeometryState(place, markerHoveredGeometry, false);
        setGeometryState(place, focusedGeometry, false);
      }
    },
    zoomToCluster,
    signal
  });
  const syncSetPlaces = (slugs: readonly string[]): void => {
    setPlaces.clear();
    for (const slug of slugs) {
      setPlaces.add(slug);
    }
    for (const [place] of markerContents.values()) {
      const marker = setMarkers.get(place.slug);
      if (!marker || (setPlaces.has(place.slug) && isPlaceVisible(place))) {
        continue;
      }
      map.removeChild(marker);
      setMarkers.delete(place.slug);
    }
    clusters.entity.update({
      features: createMapFeatures(
        Array.from(markerContents.values(), ([place]) => place).filter(
          (place) => isPlaceVisible(place) && !setPlaces.has(place.slug)
        )
      )
    });
    for (const [place, content] of markerContents.values()) {
      const isMember = setPlaces.has(place.slug);
      if (place.geometry && (content.dataset.selectionSet === 'true') !== isMember) {
        if (visibleGeometry.delete(place.slug)) {
          for (const object of mapEditorialObjects.get(place.slug) ?? []) {
            map.removeChild(object);
          }
        }
        const color = isMember
          ? getComputedStyle(mapContainer).getPropertyValue('--parcel-map-set').trim() ||
            document.documentElement.style.getPropertyValue('--parcel-map-set').trim()
          : undefined;
        mapEditorialObjects.set(
          place.slug,
          createPlaceGeometryObjects(maps, place.geometry, place.marker, color)
        );
      }
      if (isMember) {
        content.dataset.selectionSet = 'true';
      } else {
        delete content.dataset.selectionSet;
      }
      const currentMarker = setMarkers.get(place.slug);
      if (isMember && isPlaceVisible(place) && !currentMarker) {
        const marker = new maps.YMapMarker(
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

  const syncLayers = (slugs: readonly string[], added?: readonly PlaceMapItem[]): void => {
    if (added) {
      registerPlaces(added);
    }
    refreshMarkerContents();
    for (const [place, content] of markerContents.values()) {
      if (isPlaceVisible(place)) {
        continue;
      }
      if (content === document.activeElement) {
        mapContainer.focus({ preventScroll: true });
      }
      markerHoveredGeometry.delete(place.slug);
      focusedGeometry.delete(place.slug);
    }
    syncSetPlaces(slugs);
  };
  const highlight = (place: PlaceMapItem, active: boolean): boolean => {
    const marker = getMarker(place.slug);
    if (!marker) {
      return false;
    }
    if (active) {
      marker.dataset.highlighted = 'true';
      marker.setAttribute('aria-current', 'location');
    } else {
      delete marker.dataset.highlighted;
      marker.removeAttribute('aria-current');
    }
    setGeometryState(place, highlightedGeometry, active);
    return true;
  };
  const destroy = (): void => {
    for (const slug of visibleGeometry) {
      for (const object of mapEditorialObjects.get(slug) ?? []) {
        map.removeChild(object);
      }
    }

    map.removeChild(clusters.entity);
  };
  return {
    entity: clusters.entity,
    cancelFocus: clusters.cancelFocus,
    refreshVisibleMarkers,
    syncLayers,
    highlight,
    syncSetPlaces,
    destroy,
    isGeometryVisible: (slug: string) => visibleGeometry.has(slug)
  };
}
