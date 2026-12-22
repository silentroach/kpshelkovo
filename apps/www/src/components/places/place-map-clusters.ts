import { pluralize } from '@shelkovo/format';
import type { Feature } from '@yandex/ymaps3-clusterer';

import type { PlaceClusterOptions } from './place-map-marker-types';

export function createPlaceClusters({
  maps: { YMapMarker },
  clusterer: { YMapClusterer, clusterByGrid },
  mapContainer,
  features,
  maxZoom,
  getMarker,
  onVisibleMarkers,
  zoomToCluster,
  signal
}: PlaceClusterOptions) {
  const CLUSTER_GRID_SIZE = 48;
  let pendingClusterFocusId: Feature['id'] | undefined;
  let pendingClusterSource: HTMLButtonElement | undefined;
  let clusterFocusObserver: MutationObserver | undefined;
  let clusterFocusFrame: number | undefined;
  let clusterFocusMarkerRendered = false;
  let clusterFocusClusterRendered = false;
  const cancelClusterFocus = (): void => {
    clusterFocusObserver?.disconnect();
    if (clusterFocusFrame !== undefined) {
      window.cancelAnimationFrame(clusterFocusFrame);
    }
    clusterFocusObserver = undefined;
    clusterFocusFrame = undefined;
    pendingClusterFocusId = undefined;
    pendingClusterSource = undefined;
    clusterFocusMarkerRendered = false;
    clusterFocusClusterRendered = false;
  };

  const restoreClusterFocus = (): void => {
    if (pendingClusterFocusId === undefined) {
      return;
    }

    // The SDK can remove a focused cluster before inserting its replacement.
    if (document.activeElement === document.body) {
      mapContainer.focus({ preventScroll: true });
    }
    if (
      document.activeElement !== mapContainer &&
      document.activeElement !== pendingClusterSource
    ) {
      cancelClusterFocus();
      return;
    }

    const id = String(pendingClusterFocusId);
    const marker = getMarker(id);
    if (clusterFocusMarkerRendered && marker?.isConnected && mapContainer.contains(marker)) {
      cancelClusterFocus();
      marker.focus({ preventScroll: true });
      return;
    }

    if (!clusterFocusClusterRendered) {
      return;
    }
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
      if (event.detail === 0 && document.activeElement === button && features[0]) {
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
  const cancelFocusOnMove = (event: FocusEvent): void => {
    if (
      pendingClusterFocusId !== undefined &&
      event.target !== mapContainer &&
      event.target !== pendingClusterSource
    ) {
      cancelClusterFocus();
    }
  };

  document.addEventListener('pointerdown', cancelClusterFocus, { capture: true, signal });
  document.addEventListener('focusin', cancelFocusOnMove, { signal });
  signal.addEventListener('abort', cancelClusterFocus, { once: true });
  mapContainer.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab') {
        return;
      }
      if (!event.shiftKey && event.target === mapContainer && pendingClusterSource?.isConnected) {
        event.preventDefault();
        return;
      }
      cancelClusterFocus();
    },
    { signal }
  );

  const entity = new YMapClusterer({
    method: clusterByGrid({ gridSize: CLUSTER_GRID_SIZE }),
    features,
    maxZoom,
    onRender: (clusters) => {
      const visibleMarkers = new Set(
        clusters
          .filter(({ features }) => features.length === 1)
          .map(({ features }) => String(features[0]!.id))
      );
      onVisibleMarkers(visibleMarkers);
      if (clusterFocusFrame !== undefined) {
        window.cancelAnimationFrame(clusterFocusFrame);
      }
      clusterFocusFrame = undefined;
      clusterFocusMarkerRendered =
        pendingClusterFocusId !== undefined && visibleMarkers.has(String(pendingClusterFocusId));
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
      const content = getMarker(String(feature.id));

      if (!content) {
        throw new Error(`Не найден маркер места ${feature.id}`);
      }

      return new YMapMarker({ coordinates: feature.geometry.coordinates }, content);
    },
    cluster: (coordinates, features) =>
      new YMapMarker({ coordinates }, createClusterContent(features))
  });

  return { entity, cancelFocus: cancelClusterFocus };
}
