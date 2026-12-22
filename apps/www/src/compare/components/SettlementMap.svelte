<script lang="ts">
  import { formatTariff } from '@shelkovo/format';
  import { onMount, onDestroy, tick } from 'svelte';
  import type { Attachment } from 'svelte/attachments';

  import { createYandexMap } from '@/lib/yandex-maps/create-map';
  import { createOpenMapsControl } from '@/lib/yandex-maps/open-maps-control';
  import {
    installYandexMapsRuntimeHeadPersistence,
    loadYandexMaps,
    waitForStableLayout
  } from '@/lib/yandex-maps/runtime';

  import { withBase } from '../lib/url';
  import type {
    MapView,
    MarkerLike,
    Range,
    SettlementMapData,
    SettlementMapProps,
    Tip
  } from './settlement-map.types';

  let {
    settlements,
    height = 375,
    startFromMoscow = false,
    fitRevision
  }: SettlementMapProps = $props();

  let mapContainer: HTMLDivElement | undefined;
  let popupEl: HTMLDivElement | undefined;
  let popupLink: HTMLAnchorElement | undefined;
  let map: ymaps3.YMap | undefined;
  let mapInitialization: Promise<void> | undefined;
  let marks: MarkerLike[] = [];
  let activeMarker: HTMLElement | undefined;
  let isLoading = $state(true);
  let error: string | undefined = $state(undefined);
  let ymapsLoaded = $state(false);
  let destroyed = false;
  let mapLoadRequest = 0;
  let hasAutofitted = false;
  let tip: Tip | undefined = $state(undefined);

  const PAD = 32;
  const MOSCOW_LOCATION = { center: [37.6173, 55.7558], zoom: 9 } as const;

  function getRange(list: readonly SettlementMapData[]): Range | undefined {
    const vals = list.filter((item) => !item.isBaseline).map((item) => item.normalizedTariff);
    if (vals.length === 0) {
      return;
    }
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }

  function getTariffColor(tariff: number, isBaseline: boolean, range: Range | undefined): string {
    if (isBaseline) {
      return '#064b08';
    }

    if (!range || range.min === range.max) {
      return '#6a502e';
    }

    const normalized = Math.max(0, Math.min(1, (tariff - range.min) / (range.max - range.min)));
    const red = Math.round(180 + 50 * normalized);
    const green = Math.round(130 + 70 * (1 - normalized));
    const blue = Math.round(86 + 30 * (1 - normalized));
    return `rgb(${red}, ${green}, ${blue})`;
  }

  function getMapView(): MapView {
    if (settlements.length === 0) {
      return {
        location: { center: [37.6173, 55.7558], zoom: 9 },
        margin: [0, 0, 0, 0]
      };
    }

    if (settlements.length === 1) {
      const item = settlements[0];
      const zoom = 12;
      return {
        location: { center: [item.lng, item.lat], zoom },
        margin: [0, 0, 0, 0]
      };
    }

    const lat = settlements.map((s) => s.lat);
    const lng = settlements.map((s) => s.lng);
    const minLat = Math.min(...lat);
    const maxLat = Math.max(...lat);
    const minLng = Math.min(...lng);
    const maxLng = Math.max(...lng);
    return {
      location: {
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat]
        ]
      },
      margin: [PAD, PAD, PAD, PAD]
    };
  }

  const getInitialMapView = (): ReturnType<typeof getMapView> =>
    startFromMoscow ? { location: MOSCOW_LOCATION, margin: [0, 0, 0, 0] } : getMapView();

  function clearMarkers(): void {
    if (!map) {
      return;
    }

    closePopup();
    for (const item of marks) {
      map.removeChild?.(item.marker);
    }
    marks = [];
  }

  function syncMarkers(ym: typeof ymaps3): void {
    if (!map) {
      return;
    }

    const { YMapMarker } = ym;
    const range = getRange(settlements);
    const currentSlugs = new Set(settlements.map((s) => s.slug));

    for (const item of marks) {
      if (!currentSlugs.has(item.slug)) {
        if (item.el === activeMarker) {
          closePopup();
        }
        map.removeChild?.(item.marker);
        marks = marks.filter((m) => m !== item);
      }
    }

    const bySlug = new Map(marks.map((m) => [m.slug, m]));

    for (const settlement of settlements) {
      const color = getTariffColor(settlement.normalizedTariff, settlement.isBaseline, range);

      const existing = bySlug.get(settlement.slug);
      if (existing) {
        existing.el.style.background = color;
        existing.marker.update?.({
          coordinates: [settlement.lng, settlement.lat]
        });
        continue;
      }

      const el = document.createElement('button');
      el.className = 'settlement-map-marker ui-map-marker';
      el.style.background = color;
      el.setAttribute('title', settlement.name);
      el.setAttribute('type', 'button');
      el.setAttribute('aria-label', `Показать данные о поселке «${settlement.name}»`);
      el.setAttribute('aria-expanded', 'false');
      el.addEventListener('click', (evt) => {
        evt.stopPropagation();
        const current = settlements.find((s) => s.slug === settlement.slug);
        void open(current ?? settlement, el, evt.detail === 0);
      });

      const marker = new YMapMarker({ coordinates: [settlement.lng, settlement.lat] }, el);

      map.addChild(marker);
      marks.push({ slug: settlement.slug, marker, el });
    }
  }

  async function initializeMap(): Promise<void> {
    if (destroyed || !mapContainer || !ymapsLoaded) {
      return;
    }

    try {
      await waitForStableLayout();

      if (destroyed || !mapContainer) {
        return;
      }

      const ymaps3 = window.ymaps3;

      if (!ymaps3) {
        error = 'Yandex Maps API не доступен';
        isLoading = false;
        return;
      }

      await ymaps3.ready;
      if (destroyed || !mapContainer) {
        return;
      }

      const view = getInitialMapView();
      map = createYandexMap(ymaps3, mapContainer, { location: view.location }).map;

      syncMarkers(ymaps3);

      isLoading = false;

      // Применяем отступ через update(): если передать его только в конструктор,
      // виды по границам карты получают другой, слишком широкий zoom.
      if (view.location.bounds) {
        map.update?.({
          location: { ...view.location, duration: 0 },
          margin: view.margin
        });
      }

      const currentMap = map;
      void createOpenMapsControl(ymaps3, 'bottom right')
        .then((control) => {
          if (destroyed || map !== currentMap) {
            return;
          }
          currentMap.addChild(control);
        })
        .catch((err) => {
          if (destroyed || map !== currentMap) {
            return;
          }
          if (hasAutofitted) {
            requestAutofit();
            hasAutofitted = false;
          }
          clearMarkers();
          currentMap.destroy();
          map = undefined;
          console.error('Map initialization error:', err);
          error = 'Ошибка при загрузке карты';
          isLoading = false;
        });
    } catch (err) {
      if (destroyed) {
        return;
      }
      if (map) {
        clearMarkers();
        map.destroy();
        map = undefined;
      }
      console.error('Map initialization error:', err);
      error = 'Ошибка при загрузке карты';
      isLoading = false;
    }
  }

  function initMap(): Promise<void> {
    mapInitialization ??= initializeMap().finally(() => {
      mapInitialization = undefined;
    });
    return mapInitialization;
  }

  async function syncMap(autofit = false): Promise<boolean> {
    if (destroyed || !mapContainer) {
      return false;
    }

    const ymaps3 = window.ymaps3;
    if (!ymaps3) {
      error = 'Yandex Maps API не доступен';
      isLoading = false;
      return false;
    }

    try {
      if (!map || mapInitialization) {
        await initMap();
        if (destroyed || !map) {
          return false;
        }
        if (!autofit) {
          return true;
        }
      }

      closePopup();
      syncMarkers(ymaps3);
      error = undefined;
      isLoading = false;
      if (!autofit) {
        return true;
      }

      const view = getMapView();
      if (!map.update) {
        clearMarkers();
        map.destroy();
        map = undefined;
        hasAutofitted = false;
        await initMap();
        const fittedOnInit = !startFromMoscow && Boolean(map);
        hasAutofitted = fittedOnInit;
        return fittedOnInit;
      }
      map.update({
        location: {
          ...view.location,
          duration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 250
        },
        margin: view.margin
      });
      hasAutofitted = true;
      return true;
    } catch (syncError) {
      console.error('Map synchronization error:', syncError);
      error = 'Ошибка при загрузке карты';
      isLoading = false;
      return false;
    }
  }

  function closePopup(restoreFocus = false): void {
    const marker = activeMarker;
    marker?.setAttribute('aria-expanded', 'false');
    activeMarker = undefined;
    tip = undefined;

    if (restoreFocus && marker?.isConnected) {
      marker.focus();
    }
  }

  async function open(item: SettlementMapData, el: HTMLElement, moveFocus: boolean): Promise<void> {
    activeMarker?.setAttribute('aria-expanded', 'false');
    activeMarker = el;
    el.setAttribute('aria-expanded', 'true');

    tip = { item, x: 24, y: 24, up: false };
    await tick();
    if (activeMarker !== el) {
      return;
    }

    if (mapContainer) {
      const mapBox = mapContainer.getBoundingClientRect();
      const dotBox = el.getBoundingClientRect();
      const p = 12;
      if (popupEl) {
        popupEl.style.maxWidth = `${Math.max(0, mapBox.width - 2 * p)}px`;
      }
      const w = popupEl?.offsetWidth || 256;
      const cx = dotBox.left - mapBox.left + dotBox.width / 2;
      const cy = dotBox.top - mapBox.top + dotBox.height / 2;
      const x = Math.max(p + w / 2, Math.min(mapBox.width - p - w / 2, cx));
      const h = popupEl?.offsetHeight || 96;
      const up = cy - h - 16 >= p || cy + h + 16 > mapBox.height - p;
      const y = up
        ? Math.max(h + p, Math.min(mapBox.height - p, cy - 16))
        : Math.max(p, Math.min(mapBox.height - p - h, cy + 16));
      const arrowX = cx - x + w / 2;
      const gap = up ? cy - y : y - cy;
      const panelRadius = popupEl
        ? Number.parseFloat(getComputedStyle(popupEl).borderRadius)
        : Infinity;
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      // The arrow is a rotated .75rem square; leave .0625rem clear of the rounded corner.
      const arrowInset = Math.max(p, panelRadius + rootFontSize * (0.75 / Math.SQRT2 + 0.0625));

      tip = {
        item,
        x,
        y,
        up,
        arrowX:
          arrowX >= arrowInset && arrowX <= w - arrowInset && gap >= 12 && gap <= 30
            ? arrowX
            : undefined
      };
    }

    if (!moveFocus) {
      return;
    }

    await tick();
    if (activeMarker === el) {
      popupLink?.focus();
    }
  }

  const loadMap = async (): Promise<void> => {
    const request = ++mapLoadRequest;
    error = undefined;
    isLoading = true;

    try {
      await loadYandexMaps();
      if (destroyed || request !== mapLoadRequest) {
        return;
      }

      ymapsLoaded = true;
    } catch (loadError) {
      if (destroyed || request !== mapLoadRequest) {
        return;
      }

      console.error('Map setup error:', loadError);
      error = loadError instanceof Error ? loadError.message : 'Карта недоступна';
      isLoading = false;
    }
  };

  const retryMap = (): void => {
    if (isLoading) {
      return;
    }

    ymapsLoaded = false;
    void loadMap();
  };

  let pendingAutofit = false;
  let pendingAutofitRequest = 0;

  const requestAutofit = (): void => {
    pendingAutofit = true;
    pendingAutofitRequest += 1;
  };

  const synchronizePendingMap = async (): Promise<void> => {
    const autofit = pendingAutofit;
    const autofitRequest = pendingAutofitRequest;
    const synchronized = await syncMap(autofit);

    if (autofit && synchronized && autofitRequest === pendingAutofitRequest) {
      pendingAutofit = false;
    }
  };

  onMount(() => {
    let resizeObserver: ResizeObserver | undefined;

    installYandexMapsRuntimeHeadPersistence();

    const onDown = (evt: PointerEvent): void => {
      if (!tip) {
        return;
      }

      const node = evt.target;
      if (!(node instanceof Node)) {
        return;
      }
      if (popupEl?.contains(node)) {
        return;
      }

      closePopup();
    };

    const refresh = (): void => {
      if (!ymapsLoaded || error) {
        return;
      }

      if (!startFromMoscow || hasAutofitted) {
        requestAutofit();
      }
      void synchronizePendingMap();
    };

    document.addEventListener('pointerdown', onDown);
    document.addEventListener('astro:page-load', refresh);

    if (typeof ResizeObserver !== 'undefined' && mapContainer) {
      resizeObserver = new ResizeObserver(refresh);
      resizeObserver.observe(mapContainer);
    }

    void loadMap();

    return () => {
      destroyed = true;
      mapLoadRequest += 1;
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('astro:page-load', refresh);
      resizeObserver?.disconnect();
    };
  });

  onDestroy(() => {
    clearMarkers();
    if (map) {
      map.destroy();
      map = undefined;
    }
  });

  let settlementSignature = $derived(
    settlements.map((s) => `${s.slug}:${s.lat}:${s.lng}:${s.normalizedTariff}`).join('|')
  );
  let previousSettlementSignature = '';
  let previousFitRevision: number | undefined;
  let signatureReady = false;

  const captureMapContainer: Attachment<HTMLDivElement> = (element) => {
    mapContainer = element;

    return () => {
      if (mapContainer === element) {
        mapContainer = undefined;
      }
    };
  };

  const capturePopup: Attachment<HTMLDivElement> = (element) => {
    popupEl = element;

    return () => {
      if (popupEl === element) {
        popupEl = undefined;
      }
    };
  };

  const capturePopupLink: Attachment<HTMLAnchorElement> = (element) => {
    popupLink = element;

    return () => {
      if (popupLink === element) {
        popupLink = undefined;
      }
    };
  };

  const synchronizeMap = (
    signature: string,
    currentFitRevision: number | undefined,
    shouldSync: boolean
  ): Attachment<HTMLDivElement> => {
    if (!signatureReady) {
      previousSettlementSignature = signature;
      previousFitRevision = currentFitRevision;
      if ((currentFitRevision ?? 0) > 0) {
        requestAutofit();
      }
      signatureReady = true;
    } else if (signature !== previousSettlementSignature) {
      if (currentFitRevision === undefined) {
        requestAutofit();
      }
      previousSettlementSignature = signature;
    }
    if (currentFitRevision !== previousFitRevision) {
      requestAutofit();
      previousFitRevision = currentFitRevision;
    }

    return () => {
      if (!shouldSync) {
        return;
      }

      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) {
          void synchronizePendingMap();
        }
      });

      return () => {
        cancelled = true;
      };
    };
  };
</script>

<div
  data-testid="settlement-map"
  class="settlement-map"
  style={`height: ${height}px; min-height: ${height}px;`}
>
  {#if error}
    <div class="map-placeholder">
      <div class="map-message map-error">
        <div class="map-error-icon">🗺️</div>
        <p class="map-error-title">{error}</p>
        <button type="button" class="ui-btn ui-btn-sm ui-btn-ghost map-retry" onclick={retryMap}>
          Попробовать снова
        </button>
      </div>
    </div>
  {/if}

  {#if tip}
    <div
      class="map-popup"
      style={`left: ${tip.x}px; top: ${tip.y}px; transform: translate(-50%, ${tip.up ? '-100%' : '0%'});`}
      data-testid="map-popup"
    >
      <div class="map-popup-anchor">
        <div {@attach capturePopup} class="map-popup-panel" data-testid="map-popup-panel">
          <div class="map-popup-header">
            <a
              {@attach capturePopupLink}
              class="map-popup-link"
              href={withBase(`settlements/${tip.item.slug}/`)}
              target="_parent"
              data-testid="map-popup-link"
            >
              {tip.item.shortName}
            </a>
            <button
              type="button"
              class="map-popup-close"
              aria-label="Закрыть попап"
              onclick={() => {
                closePopup(true);
              }}
            >
              <svg
                viewBox="0 0 20 20"
                class="map-popup-close-icon"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M5 5l10 10M15 5L5 15"></path>
              </svg>
            </button>
          </div>
          {#if tip.item.companyText}
            <p class="map-popup-company">
              {tip.item.companyText}
            </p>
          {/if}
          <p class="map-popup-tariff" title={tip.item.tariffHint}>
            <strong>{tip.item.tariffText ?? formatTariff(tip.item.normalizedTariff)}</strong>
          </p>
        </div>
        {#if tip.arrowX !== undefined}
          <div
            class="map-popup-arrow"
            class:map-popup-arrow--up={tip.up}
            class:map-popup-arrow--down={!tip.up}
            style:left={`${tip.arrowX}px`}
            data-testid="map-popup-arrow"
            aria-hidden="true"
          ></div>
        {/if}
      </div>
    </div>
  {/if}

  <div
    {@attach captureMapContainer}
    {@attach synchronizeMap(settlementSignature, fitRevision, ymapsLoaded && !error)}
    class="map-canvas"
  ></div>
</div>

<style>
  .settlement-map {
    position: relative;
    /* Keep SDK control layers below site navigation. */
    isolation: isolate;
    width: 100%;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    background: var(--color-bg-soft);
  }

  :global(.settlement-map-marker) {
    cursor: pointer;
  }

  :global(.settlement-map-marker:focus-visible) {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
  }

  .map-canvas {
    container-type: inline-size;
    width: 100%;
    height: 100%;
  }

  .map-canvas :global(:is(a, button):focus-visible) {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: 0.125rem;
    box-shadow: 0 0 0 0.4375rem var(--color-surface);
  }

  @container (max-width: 32rem) {
    .map-canvas :global(.ymaps3--map-copyrights_bottom) {
      bottom: 3.5rem;
    }
  }

  .map-popup {
    pointer-events: none;
  }

  .map-placeholder {
    position: absolute;
    inset: 0;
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

  .map-message {
    text-align: center;
  }

  .map-popup-tariff {
    color: var(--color-text-muted);
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  .map-error {
    max-width: 28rem;
    padding-inline: 1rem;
  }

  .map-error-icon {
    margin-bottom: 0.75rem;
    font-size: 2.25rem;
    line-height: 2.5rem;
  }

  .map-error-title {
    margin-bottom: 0.5rem;
    color: var(--color-text);
    font-weight: 600;
  }

  .map-retry {
    margin-inline: auto;
  }

  .map-popup {
    position: absolute;
    z-index: 10;
  }

  .map-popup-anchor {
    position: relative;
  }

  .map-popup-panel {
    width: 16rem;
    border: 1px solid var(--surface-glass-border);
    border-radius: var(--radius-2xl);
    padding: 0.75rem;
    background: var(--surface-glass-reading);
    -webkit-backdrop-filter: var(--surface-glass-filter);
    backdrop-filter: var(--surface-glass-filter);
    box-shadow: var(--surface-glass-highlight), var(--shadow-2);
    pointer-events: auto;
  }

  .map-popup-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .map-popup-link {
    color: var(--color-text);
    font-size: 1rem;
    font-weight: 600;
    line-height: 1.5rem;
  }

  .map-popup-link:hover {
    color: var(--color-primary);
  }

  .map-popup-close {
    flex: none;
    display: grid;
    width: 2.75rem;
    height: 2.75rem;
    margin: -0.625rem -0.625rem 0 0;
    place-items: center;
    border-radius: var(--radius-full);
    cursor: pointer;
    color: var(--color-text-muted);
  }

  .map-popup-close:hover {
    color: var(--color-text);
  }

  .map-popup-close:focus-visible {
    outline: 0.1875rem solid var(--color-focus);
    outline-offset: -0.1875rem;
  }

  .map-popup-close-icon {
    box-sizing: content-box;
    width: 1rem;
    height: 1rem;
    padding: 0.375rem;
    border-radius: var(--radius-full);
  }

  .map-popup-close:hover .map-popup-close-icon {
    background: var(--color-surface-muted);
  }

  .map-popup-company {
    margin-bottom: 0.5rem;
    color: var(--color-text-muted);
    font-size: 0.75rem;
    line-height: 0.9375rem;
  }

  .map-popup-tariff {
    margin-bottom: 0;
  }

  .map-popup-arrow {
    position: absolute;
    /* Keep the joining edge above the panel's backdrop stacking context. */
    z-index: 1;
    width: 0.75rem;
    height: 0.75rem;
    border: 1px solid var(--surface-glass-border);
    background: var(--surface-glass-arrow);
    transform: translateX(-50%) rotate(45deg);
  }

  .map-popup-arrow--up {
    bottom: -0.375rem;
    border-top: 0;
    border-left: 0;
  }

  .map-popup-arrow--down {
    top: -0.375rem;
    border-right: 0;
    border-bottom: 0;
  }
</style>
