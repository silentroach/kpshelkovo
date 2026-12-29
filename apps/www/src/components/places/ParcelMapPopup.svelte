<script lang="ts">
  import { onDestroy } from 'svelte';

  import type { ParcelDetailsPublicDto } from '@/lib/parcels/details-public-schema';
  import type { ParcelPart } from '@/lib/parcels/schema';

  import { formatParcelArea, hasOffer, parcelCardPath } from './parcel-card';
  import type { ParcelMapItem } from './parcel-layer-types';

  let {
    mapContainer,
    partNames,
    onclose
  }: {
    readonly mapContainer?: HTMLElement;
    readonly partNames: Readonly<Record<ParcelPart, string>>;
    readonly onclose: () => void;
  } = $props();
  let map: ymaps3.YMap | undefined;
  let destroyed = false;
  const areaFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const priceFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  let popupElement: HTMLDivElement | undefined = $state(undefined);
  let popupClose: HTMLButtonElement | undefined = $state(undefined);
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
  let popupAnchor: ymaps3.YMapMarker | undefined;
  let anchorElement: HTMLDivElement | undefined;
  let positionFrame: number | undefined;
  let selectionRevision = 0;
  const detailsCache = new Map<string, ParcelDetailsPublicDto>();
  const detailsRequests = new Map<string, Promise<ParcelDetailsPublicDto>>();
  export const positionPopup = (): void => {
    if (!selectedParcel || !mapContainer) {
      return;
    }
    const rect = mapContainer.getBoundingClientRect();
    const anchor = anchorElement?.isConnected ? anchorElement.getBoundingClientRect() : undefined;
    const width = popupElement?.offsetWidth || Math.min(240, Math.max(0, rect.width - 24));
    const height = popupElement?.offsetHeight || 160;
    const top = Math.min(112, Math.max(12, rect.height / 4));
    const bottom = Math.min(48, Math.max(12, rect.height / 5));
    const x = anchor ? anchor.left - rect.left + anchor.width / 2 : rect.width / 2;
    const y = anchor ? anchor.top - rect.top + anchor.height / 2 : rect.height / 2;
    const gap = 40;
    const anchorVisible = anchor && x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;
    const maxY = rect.height - bottom - height;
    let popupX = Math.max(12, Math.min(rect.width - width - 12, x - width / 2));
    let popupY: number;
    if (y - height - gap >= top && y - height - gap <= maxY) {
      popupY = y - height - gap;
    } else if (y + gap <= maxY) {
      popupY = Math.max(top, y + gap);
    } else if (anchorVisible && x + gap + width <= rect.width - 12) {
      popupX = x + gap;
      popupY = Math.max(top, Math.min(maxY, y - height / 2));
    } else if (anchorVisible && x - gap - width >= 12) {
      popupX = x - gap - width;
      popupY = Math.max(top, Math.min(maxY, y - height / 2));
    } else {
      popupY = Math.max(top, Math.min(maxY, y - height - gap));
    }
    const arrowX = x - popupX;
    const panel = popupElement?.querySelector<HTMLElement>('.parcel-map-popup__panel');
    const panelRadius = panel ? Number.parseFloat(getComputedStyle(panel).borderRadius) : Infinity;
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    // The arrow is a rotated .75rem square; leave .0625rem clear of the rounded corner.
    const arrowInset = Math.max(12, panelRadius + rootFontSize * (0.75 / Math.SQRT2 + 0.0625));
    let arrow: 'up' | 'down' | undefined;
    if (anchorVisible && arrowX >= arrowInset && arrowX <= width - arrowInset) {
      if (y >= popupY + height + 16 && y - popupY - height <= gap + 8) {
        arrow = 'down';
      } else if (y <= popupY - 16 && popupY - y <= gap + 8) {
        arrow = 'up';
      }
    }
    popupPosition = {
      x: popupX,
      y: popupY,
      arrowX,
      arrow
    };
  };
  export const schedulePopupPosition = (): void => {
    if (!selectedParcel) {
      return;
    }
    if (positionFrame !== undefined) {
      window.cancelAnimationFrame(positionFrame);
    }
    positionFrame = window.requestAnimationFrame(() => {
      positionFrame = undefined;
      positionPopup();
    });
  };
  const loadDetails = async (code: string): Promise<ParcelDetailsPublicDto> => {
    const cached = detailsCache.get(code);
    if (cached) {
      return cached;
    }
    let pending = detailsRequests.get(code);
    if (!pending) {
      pending = (async () => {
        const response = await fetch(`/map/data/parcels/details/${encodeURIComponent(code)}.json`);
        if (!response.ok) {
          throw new Error('Не удалось загрузить сведения об участке');
        }
        const details = (await response.json()) as ParcelDetailsPublicDto;
        if (!details || details.code !== code || !Array.isArray(details.price?.history)) {
          throw new Error('Неверный формат сведений об участке');
        }
        // Полную историю проверяет сборка; здесь защищаем только значения, показанные в попапе.
        const last = details.price.last;
        if (
          (details.area !== undefined && (!Number.isFinite(details.area) || details.area <= 0)) ||
          (last !== undefined &&
            (!Number.isFinite(last) || last <= 0 || last !== details.price.history.at(-1)?.[1]))
        ) {
          throw new Error('Неверный формат сведений об участке');
        }
        return details;
      })();
      detailsRequests.set(code, pending);
      void pending.then(
        (details) => {
          detailsRequests.delete(code);
          if (!destroyed) {
            detailsCache.set(code, details);
          }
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
    if (selectedDetails) {
      return;
    }
    void loadDetails(item.code).then(
      (details) => {
        if (destroyed || selectionRevision !== revision) {
          return;
        }
        selectedDetails = details;
        detailsLoading = false;
        schedulePopupPosition();
      },
      () => {
        if (destroyed || selectionRevision !== revision) {
          return;
        }
        detailsLoading = false;
        detailsError = true;
        schedulePopupPosition();
      }
    );
  };
  const retryDetails = () => {
    if (selectedParcel && !detailsLoading) {
      showDetails(selectedParcel);
    }
  };
  const removePopupAnchor = (): void => {
    if (popupAnchor && map) {
      map.removeChild(popupAnchor);
    }
    anchorElement?.remove();
    popupAnchor = undefined;
    anchorElement = undefined;
    popupPosition = undefined;
    if (positionFrame !== undefined) {
      window.cancelAnimationFrame(positionFrame);
    }
    positionFrame = undefined;
  };

  export const clear = (): void => {
    selectionRevision++;
    selectedParcel = undefined;
    selectedDetails = undefined;
    detailsLoading = false;
    detailsError = false;

    removePopupAnchor();
    map = undefined;
  };
  onDestroy(() => {
    destroyed = true;
    clear();
  });
  export const show = (item: ParcelMapItem, currentMap: ymaps3.YMap): void => {
    clear();
    map = currentMap;
    selectedParcel = item;
    anchorElement = document.createElement('div');
    anchorElement.className = 'parcel-map-popup-anchor';
    popupAnchor = new window.ymaps3.YMapMarker(
      { coordinates: item.labelCoordinates },
      anchorElement
    );
    map.addChild(popupAnchor);
    positionPopup();
    schedulePopupPosition();
    if (hasOffer(item) && !item.listing) {
      showDetails(item);
    }
  };
  export const focusClose = (): void => popupClose?.focus({ preventScroll: true });
  export const contains = (target: Node): boolean => Boolean(popupElement?.contains(target));
</script>

{#if selectedParcel}
  {const offered = $derived(hasOffer(selectedParcel))}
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
          <strong>
            <span class="ui-visually-hidden">Участок {selectedParcel.code}</span><span
              aria-hidden="true"
            >
              {selectedParcel.code.split('-')[1] ?? selectedParcel.code}
            </span>
          </strong>
          {#if !selectedParcel.listing && selectedParcel.status === 'reserved'}
            <span
              class="parcel-map-popup__lock"
              role="img"
              aria-label="Забронирован"
              title="Забронирован"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <rect x="3" y="7" width="10" height="7" rx="1" />
                <path d="M5 7V5a3 3 0 0 1 6 0v2" />
              </svg>
            </span>
          {/if}
          <span class="parcel-map-popup__part">{partNames[selectedParcel.part]}</span>
        </div>
        <button
          bind:this={popupClose}
          type="button"
          class="parcel-map-popup__close"
          aria-label="Закрыть сведения об участке"
          onclick={onclose}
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
      {#if offered && selectedParcel.house}
        <p class="parcel-map-popup__house">
          <span class="parcel-map-icon--house" role="img" aria-label="Дом"></span>
          {#if selectedParcel.house.areaM2}
            {areaFormatter.format(selectedParcel.house.areaM2)} м²
          {/if}
        </p>
      {/if}
      <div class="parcel-map-popup__summary">
        {#if detailsLoading}
          <p role="status">Загружаем сведения…</p>
        {:else if detailsError}
          <p role="alert">Не удалось загрузить сведения об участке.</p>
          <button type="button" class="parcel-map-popup__retry" onclick={retryDetails}>
            Повторить
          </button>
        {:else}
          {const area = $derived(selectedDetails ? selectedDetails.area : selectedParcel.area)}
          <p class="parcel-map-popup__area">
            {area ? formatParcelArea(area) : 'Нет данных о площади'}
          </p>
        {/if}
        {#if offered && (selectedParcel.listing || selectedDetails)}
          {const price = $derived(selectedParcel.listing?.price ?? selectedDetails?.price.last)}
          <p class="parcel-map-popup__price">
            {#if price}
              <strong>{priceFormatter.format(price)} ₽</strong>
            {:else}
              Нет данных о цене
            {/if}
          </p>
        {/if}
        <a
          class="site-text-link"
          href={parcelCardPath(selectedParcel)}
          aria-label={`Карточка участка ${selectedParcel.code}`}
        >
          Карточка участка
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 2l4 4-4 4" />
          </svg>
        </a>
      </div>
      {#if selectedParcel.listing}
        <a class="site-text-link" href={selectedParcel.listing.url}>Частное объявление</a>
      {/if}
    </div>
    {#if popupPosition?.arrow}
      <span
        class={['parcel-map-popup__arrow', `parcel-map-popup__arrow--${popupPosition.arrow}`]}
        style:left={`${popupPosition.arrowX}px`}
        aria-hidden="true"
      ></span>
    {/if}
  </div>
{/if}

<style>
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
    align-items: center;
    gap: 0.5rem;
    white-space: nowrap;
  }

  .parcel-map-popup__part {
    color: var(--color-text-muted);
    translate: 0 0.5px;
  }

  .parcel-map-popup__house {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .parcel-map-popup__area {
    color: var(--color-text-muted);
  }

  .parcel-map-popup__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
  }

  .parcel-map-popup__area:has(+ .parcel-map-popup__price) {
    flex-basis: 100%;
    margin-bottom: 0.25rem;
  }

  .parcel-map-popup__summary a {
    display: inline-flex;
    align-items: center;
    gap: 0.1875rem;
    font-size: 0.8125rem;
    white-space: nowrap;
    line-height: 1.5rem;
  }

  .parcel-map-popup__summary a:not(:hover, :focus-visible) {
    text-decoration-line: none;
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

  .parcel-map-popup :is(button, a):focus-visible {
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
</style>
