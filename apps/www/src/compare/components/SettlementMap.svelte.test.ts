import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import type { YMapControlsProps } from '@yandex/ymaps3-types';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import SettlementMap from './SettlementMap.svelte';
import SettlementsExplorer from './SettlementsExplorer.svelte';

vi.mock(import('@/lib/yandex-maps/runtime'), async (importOriginal) => {
  const runtime = await importOriginal();
  return {
    ...runtime,
    // The runtime loader calls its own layout helper, not this mocked export.
    // With the test SDK installed, retain readiness without either layout delay.
    // Script loading and recovery remain covered by the real runtime tests.
    waitForStableLayout: async () => {},
    loadYandexMaps: async () => {
      const maps = window.ymaps3;
      if (!maps) {
        return runtime.loadYandexMaps();
      }
      await maps.ready;
    }
  };
});

const mockMap = {
  addChild: vi.fn(),
  removeChild: vi.fn(),
  update: vi.fn(),
  destroy: vi.fn()
};
const nativeControl = {};
const createControl = vi.fn(function (_props: YMapControlsProps, _children: readonly unknown[]) {
  return nativeControl;
});
const extras = { YMapOpenMapsButton: vi.fn(function () {}) };
const importModule = vi.fn(async (_module: string) => extras);

const markers: HTMLElement[] = [];
let resizeMap: (() => void) | undefined;

class TestResizeObserver implements ResizeObserver {
  public constructor(callback: ResizeObserverCallback) {
    resizeMap = () => callback([], this);
  }

  public disconnect(): void {}
  public observe(): void {}
  public unobserve(): void {}
}

const mockYandexMaps = {
  ready: Promise.resolve(),
  import: importModule,
  YMapControls: createControl,
  Map: vi.fn(function Map() {
    return mockMap;
  }),
  YMap: vi.fn(function YMap(_container: unknown, _options: unknown) {
    return mockMap;
  }),
  YMapDefaultSchemeLayer: vi.fn(function YMapDefaultSchemeLayer() {
    return {};
  }),
  YMapDefaultFeaturesLayer: vi.fn(function YMapDefaultFeaturesLayer() {
    return {};
  }),
  YMapMarker: vi.fn(function YMapMarker(_: unknown, el: HTMLElement) {
    markers.push(el);
    return { el, update: vi.fn() };
  })
};

// Мок данных поселков.
const mockSettlements = [
  {
    slug: 'shelkovo',
    name: 'КП Шелково',
    shortName: 'Шелково',
    lat: 55.8234,
    lng: 37.1456,
    normalizedTariff: 120,
    isBaseline: true,
    companyText: 'ОК "Комфорт"'
  },
  {
    slug: 'lesnoe',
    name: 'КП Лесное',
    shortName: 'Лесное',
    lat: 55.85,
    lng: 37.2,
    normalizedTariff: 80,
    isBaseline: false,
    companyText: 'УК Лесное'
  },
  {
    slug: 'usadby',
    name: 'Усадьбы Истра',
    shortName: 'Усадьбы Истра',
    lat: 55.78,
    lng: 37.1,
    normalizedTariff: 150,
    isBaseline: false,
    companyText: 'УК Усадьбы'
  }
];

describe('SettlementMap', () => {
  let popupGeometryStyles: HTMLStyleElement;

  beforeEach(() => {
    // DOM tests do not load the app tokens or component CSS; provide resolved geometry only.
    popupGeometryStyles = document.createElement('style');
    popupGeometryStyles.dataset.popupGeometryFixture = 'settlement';
    popupGeometryStyles.textContent =
      'html { font-size: 16px; } .map-popup-panel { border-radius: 16px; }';
    document.head.append(popupGeometryStyles);
    vi.clearAllMocks();
    markers.length = 0;
    resizeMap = undefined;
    Object.defineProperty(mockYandexMaps, 'ready', {
      value: Promise.resolve(),
      writable: true,
      configurable: true
    });
    document.head
      .querySelectorAll('[data-yandex-maps-api="true"], [data-yandex-maps-test="true"]')
      .forEach((node) => node.remove());

    Object.defineProperty(window, 'ymaps3', {
      value: mockYandexMaps,
      writable: true,
      configurable: true
    });
  });

  afterEach(() => {
    popupGeometryStyles.remove();
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.head
      .querySelectorAll('[data-yandex-maps-api="true"], [data-yandex-maps-test="true"]')
      .forEach((node) => node.remove());
    delete (window as { ymaps3?: unknown }).ymaps3;
  });

  it('reserves the map area without a loading overlay', () => {
    const { container } = render(SettlementMap, {
      props: { settlements: mockSettlements, height: 420 }
    });

    const mapContainer = container.querySelector('[data-testid="settlement-map"]');
    expect(mapContainer?.getAttribute('style')).toContain('height: 420px; min-height: 420px;');
    expect(mapContainer?.querySelector('.map-canvas')).toBeTruthy();
    expect(mapContainer?.querySelector('.map-placeholder')).toBeNull();
    expect(container.textContent).not.toContain('Загрузка карты');
  });

  it('creates markers for all settlements when ymaps3 is available', async () => {
    render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    await waitFor(() => {
      expect(markers.length).toBe(mockSettlements.length);
    });
  });

  it('owns one bottom-right native control per mount and releases it with the map', async () => {
    const first = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(mockMap.addChild).toHaveBeenCalledWith(nativeControl));
    expect(createControl.mock.calls[0]?.[0]).toEqual({ position: 'bottom right' });
    first.unmount();
    expect(mockMap.destroy).toHaveBeenCalledOnce();

    const second = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(createControl).toHaveBeenCalledTimes(2));
    expect(markers).toHaveLength(mockSettlements.length * 2);
    expect(second.container.querySelector('.map-placeholder')).toBeNull();
    second.unmount();
    expect(mockMap.destroy).toHaveBeenCalledTimes(2);
  });

  it.each(['resolve', 'reject'] as const)(
    'ignores a late control import %s after hiding and showing the map again',
    async (outcome) => {
      const firstMap = {
        addChild: vi.fn(),
        removeChild: vi.fn(),
        update: vi.fn(),
        destroy: vi.fn()
      };
      mockYandexMaps.YMap.mockImplementationOnce(function YMap() {
        return firstMap;
      });
      const imported = Promise.withResolvers<typeof extras>();
      importModule.mockReturnValueOnce(imported.promise);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const view = render(SettlementMap, { props: { settlements: mockSettlements } });
      await waitFor(() => expect(importModule).toHaveBeenCalledOnce());
      view.unmount();
      expect(firstMap.destroy).toHaveBeenCalledOnce();

      const shownAgain = render(SettlementMap, { props: { settlements: mockSettlements } });
      await waitFor(() => expect(mockMap.addChild).toHaveBeenCalledWith(nativeControl));
      expect(markers).toHaveLength(mockSettlements.length * 2);

      if (outcome === 'resolve') {
        imported.resolve(extras);
      } else {
        imported.reject(new Error('Stale control'));
      }
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      expect(firstMap.addChild).not.toHaveBeenCalledWith(nativeControl);
      expect(mockMap.destroy).not.toHaveBeenCalled();
      expect(shownAgain.queryByRole('button', { name: 'Попробовать снова' })).toBeNull();
      expect(log).not.toHaveBeenCalled();
    }
  );

  it.each(['resolve', 'reject'] as const)(
    'ignores a late control import %s after replacing the map',
    async (outcome) => {
      const firstMap = {
        addChild: vi.fn(),
        removeChild: vi.fn(),
        update: vi.fn(),
        destroy: vi.fn()
      };
      mockYandexMaps.YMap.mockImplementationOnce(function YMap() {
        return firstMap;
      });
      const imported = Promise.withResolvers<typeof extras>();
      importModule.mockReturnValueOnce(imported.promise);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { rerender } = render(SettlementMap, { props: { settlements: mockSettlements } });
      await waitFor(() => expect(importModule).toHaveBeenCalledOnce());

      Reflect.set(firstMap, 'update', undefined);
      await rerender({ settlements: [mockSettlements[1]] });
      await waitFor(() => expect(mockMap.addChild).toHaveBeenCalledWith(nativeControl));
      expect(firstMap.destroy).toHaveBeenCalledOnce();
      expect(firstMap.removeChild).toHaveBeenCalledTimes(mockSettlements.length);

      if (outcome === 'resolve') {
        imported.resolve(extras);
      } else {
        imported.reject(new Error('Stale control'));
      }
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      expect(firstMap.addChild).not.toHaveBeenCalledWith(nativeControl);
      expect(mockMap.destroy).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    }
  );

  it('does not create a map if SDK readiness completes after unmount', async () => {
    const ready = Promise.withResolvers<void>();
    let reads = 0;
    Object.defineProperty(mockYandexMaps, 'ready', {
      configurable: true,
      get: () => (++reads === 1 ? Promise.resolve() : ready.promise)
    });
    const view = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(reads).toBe(2));
    view.unmount();
    ready.resolve();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(mockYandexMaps.YMap).not.toHaveBeenCalled();
    expect(importModule).not.toHaveBeenCalled();
  });

  it('renders markers and popups and synchronizes filters before the control finishes loading', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    const imported = Promise.withResolvers<typeof extras>();
    importModule.mockReturnValueOnce(imported.promise);
    const { container, rerender } = render(SettlementMap, {
      props: { settlements: mockSettlements }
    });
    await waitFor(() => expect(importModule).toHaveBeenCalledOnce());
    expect(markers).toHaveLength(mockSettlements.length);
    expect(mockMap.addChild).not.toHaveBeenCalledWith(nativeControl);
    markers[1]?.click();
    await waitFor(() =>
      expect(container.querySelector('[data-testid="map-popup-link"]')).toBeTruthy()
    );

    await rerender({ settlements: [mockSettlements[1]] });
    resizeMap?.();
    await waitFor(() => {
      expect(mockMap.removeChild).toHaveBeenCalledTimes(2);
      expect(mockMap.update).toHaveBeenCalled();
    });
    expect(mockYandexMaps.YMap).toHaveBeenCalledOnce();
    expect(mockMap.addChild).not.toHaveBeenCalledWith(nativeControl);
    expect(container.querySelector('[data-testid="map-popup"]')).toBeNull();
    markers[1]?.click();
    await waitFor(() =>
      expect(
        container.querySelector<HTMLAnchorElement>('[data-testid="map-popup-link"]')?.href
      ).toContain('/settlements/lesnoe/')
    );

    imported.resolve(extras);
    await waitFor(() => expect(mockMap.addChild).toHaveBeenCalledWith(nativeControl));
    expect(createControl).toHaveBeenCalledOnce();
  });

  it('keeps a tall popup inside the map and points the arrow at its marker only when aligned', async () => {
    const { container } = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(markers).toHaveLength(mockSettlements.length));
    const canvas = container.querySelector('.map-canvas');
    const marker = markers[0];
    if (!canvas || !marker) {
      throw new Error('Map or marker missing');
    }
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 320,
      height: 180
    } as DOMRect);
    const markerRect = { left: 0, top: 120, width: 20, height: 20 };
    vi.spyOn(marker, 'getBoundingClientRect').mockImplementation(() => markerRect as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains('map-popup-panel') ? 110 : 0;
    });

    marker.click();
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>('[data-testid="map-popup"]')?.style.top).toBe(
        '122px'
      )
    );
    expect(container.querySelector('[data-testid="map-popup-arrow"]')).toBeNull();

    markerRect.left = 20;
    markerRect.top = 140;
    await fireEvent.click(marker);
    expect(container.querySelector('[data-testid="map-popup-arrow"]')).toBeNull();

    markerRect.left = 90;
    markerRect.top = 140;
    marker.click();
    await waitFor(() =>
      expect(
        container.querySelector<HTMLElement>('[data-testid="map-popup-arrow"]')?.style.left
      ).toBe('88px')
    );
  });

  it('uses the actual popup width near the map edge', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    const { container } = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(markers).toHaveLength(mockSettlements.length));
    const canvas = container.querySelector('.map-canvas');
    const marker = markers[0];
    if (!canvas || !marker) {
      throw new Error('Map or marker missing');
    }
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 220
    } as DOMRect);
    const markerRect = {
      left: 360,
      top: 140,
      width: 20,
      height: 20
    };
    vi.spyOn(marker, 'getBoundingClientRect').mockImplementation(() => markerRect as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains('map-popup-panel') ? 320 : 0;
    });

    marker.click();
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>('[data-testid="map-popup"]')?.style.left).toBe(
        '228px'
      )
    );
    expect(container.querySelector('[data-testid="map-popup-arrow"]')).toBeNull();

    markerRect.left = 330;
    await fireEvent.click(marker);
    await waitFor(() =>
      expect(
        container.querySelector<HTMLElement>('[data-testid="map-popup-arrow"]')?.style.left
      ).toBe('272px')
    );
    popupGeometryStyles.textContent =
      'html { font-size: 32px; } .map-popup-panel { border-radius: 32px; }';
    resizeMap?.();
    await waitFor(() => expect(container.querySelector('[data-testid="map-popup"]')).toBeNull());
    await fireEvent.click(marker);
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>('[data-testid="map-popup"]')?.style.left).toBe(
        '228px'
      )
    );
    expect(container.querySelector('[data-testid="map-popup-arrow"]')).toBeNull();
    markerRect.left = 320;
    await fireEvent.click(marker);
    await waitFor(() =>
      expect(
        container.querySelector<HTMLElement>('[data-testid="map-popup-arrow"]')?.style.left
      ).toBe('262px')
    );
  });

  it('keeps an enlarged popup inside a narrower map', async () => {
    const { container } = render(SettlementMap, { props: { settlements: mockSettlements } });
    await waitFor(() => expect(markers).toHaveLength(mockSettlements.length));
    const canvas = container.querySelector('.map-canvas');
    const marker = markers[0];
    if (!canvas || !marker) {
      throw new Error('Map or marker missing');
    }
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 300,
      height: 220
    } as DOMRect);
    vi.spyOn(marker, 'getBoundingClientRect').mockReturnValue({
      left: 260,
      top: 140,
      width: 20,
      height: 20
    } as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains('map-popup-panel')
        ? Math.min(320, Number.parseInt(this.style.maxWidth))
        : 0;
    });

    marker.click();
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>('[data-testid="map-popup"]')?.style.left).toBe(
        '150px'
      )
    );
    expect(
      container.querySelector<HTMLElement>('[data-testid="map-popup-panel"]')?.style.maxWidth
    ).toBe('276px');
    expect(container.querySelector('[data-testid="map-popup-arrow"]')).toBeNull();
  });

  it('destroys the partial map after control import failure and retries with a fresh control', async () => {
    const imported = Promise.withResolvers<typeof extras>();
    importModule.mockReturnValueOnce(imported.promise);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container, getByRole } = render(SettlementMap, {
      props: { settlements: mockSettlements, startFromMoscow: true, fitRevision: 1 }
    });
    await waitFor(() => expect(importModule).toHaveBeenCalledOnce());
    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    expect(markers).toHaveLength(mockSettlements.length);
    expect(mockMap.destroy).not.toHaveBeenCalled();
    markers[1]?.click();
    await waitFor(() => expect(container.querySelector('[data-testid="map-popup"]')).toBeTruthy());
    imported.reject(new Error('Control unavailable'));
    const retry = await waitFor(() => getByRole('button', { name: 'Попробовать снова' }));
    expect(mockMap.destroy).toHaveBeenCalledOnce();
    expect(mockMap.removeChild).toHaveBeenCalledTimes(mockSettlements.length);
    expect(mockMap.addChild).not.toHaveBeenCalledWith(nativeControl);
    expect(container.querySelector('[data-testid="map-popup"]')).toBeNull();
    await fireEvent.click(retry);
    await waitFor(() => {
      expect(mockMap.addChild).toHaveBeenCalledWith(nativeControl);
      expect(mockMap.update).toHaveBeenCalledTimes(2);
    });
    expect(importModule).toHaveBeenCalledTimes(2);
    expect(markers).toHaveLength(mockSettlements.length * 2);
    expect(container.querySelector('.map-placeholder')).toBeNull();
    markers[mockSettlements.length + 1]?.click();
    await waitFor(() => expect(container.querySelector('[data-testid="map-popup"]')).toBeTruthy());
  });

  it('starts the explorer map over Moscow without an initial autofit', async () => {
    render(SettlementMap, {
      props: { settlements: mockSettlements, startFromMoscow: true }
    });

    await waitFor(() => expect(mockYandexMaps.YMap).toHaveBeenCalledOnce());

    expect(mockYandexMaps.YMap.mock.calls[0]?.[1]).toMatchInlineSnapshot(`
      {
        "copyrightsPosition": "bottom left",
        "distributionPosition": "bottom right",
        "location": {
          "center": [
            37.6173,
            55.7558,
          ],
          "zoom": 9,
        },
        "mode": "auto",
      }
    `);
    expect(mockMap.update).not.toHaveBeenCalled();
  });

  it('autofits after an explicit explorer filter revision', async () => {
    const { rerender } = render(SettlementMap, {
      props: {
        settlements: mockSettlements,
        startFromMoscow: true,
        fitRevision: 0
      }
    });

    await waitFor(() => expect(mockYandexMaps.YMap).toHaveBeenCalledOnce());
    expect(mockMap.update).not.toHaveBeenCalled();

    await rerender({
      settlements: [mockSettlements[1]],
      startFromMoscow: true,
      fitRevision: 1
    });

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    expect(mockMap.update.mock.calls[0]?.[0]).toMatchInlineSnapshot(`
      {
        "location": {
          "center": [
            37.2,
            55.85,
          ],
          "duration": 250,
          "zoom": 12,
        },
        "margin": [
          0,
          0,
          0,
          0,
        ],
      }
    `);
  });

  it('reads the live motion preference on each autofit without moving for preference changes', async () => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduce = false;
    vi.spyOn(preference, 'matches', 'get').mockImplementation(() => reduce);
    vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
    const { rerender } = render(SettlementMap, {
      props: { settlements: mockSettlements, startFromMoscow: true, fitRevision: 0 }
    });
    await waitFor(() => expect(mockYandexMaps.YMap).toHaveBeenCalledOnce());

    for (const [index, reduced] of [false, true, false].entries()) {
      reduce = reduced;
      preference.dispatchEvent(new Event('change'));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      expect(mockMap.update).toHaveBeenCalledTimes(index);
      await rerender({
        settlements: [mockSettlements[1]],
        startFromMoscow: true,
        fitRevision: index + 1
      });
      await waitFor(() => expect(mockMap.update).toHaveBeenCalledTimes(index + 1));
    }
    expect(mockMap.update.mock.calls.map(([update]) => update.location.duration))
      .toMatchInlineSnapshot(`
        [
          250,
          0,
          250,
        ]
      `);
    expect(mockYandexMaps.YMap).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    'keeps initial bounds fitting instant and ignores sorting with reduce=%s',
    async (reduce) => {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      vi.spyOn(preference, 'matches', 'get').mockReturnValue(reduce);
      vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
      const { rerender } = render(SettlementMap, {
        props: { settlements: mockSettlements, fitRevision: 0 }
      });
      await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
      expect(mockMap.update.mock.calls[0]?.[0].location.duration).toBe(0);
      mockMap.update.mockClear();

      await rerender({ settlements: mockSettlements.toReversed(), fitRevision: 0 });
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      expect(mockMap.update).not.toHaveBeenCalled();
      expect(mockMap.removeChild).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])('keeps the last rapid filter revision with reduce=%s', async (reduce) => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    vi.spyOn(preference, 'matches', 'get').mockReturnValue(reduce);
    vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
    const { rerender } = render(SettlementMap, {
      props: { settlements: mockSettlements, startFromMoscow: true, fitRevision: 0 }
    });
    await waitFor(() => expect(markers).toHaveLength(mockSettlements.length));
    await Promise.all([
      rerender({ settlements: [mockSettlements[0]], fitRevision: 1 }),
      rerender({ settlements: [mockSettlements[1]], fitRevision: 2 }),
      rerender({ settlements: [mockSettlements[2]], fitRevision: 3 })
    ]);
    await waitFor(() => expect(mockMap.update).toHaveBeenCalled());
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(mockMap.update.mock.calls.map(([update]) => update.location)).toEqual([
      { center: [37.1, 55.78], zoom: 12, duration: reduce ? 0 : 250 }
    ]);
    expect(mockMap.removeChild.mock.calls.map(([marker]) => marker.el.title))
      .toMatchInlineSnapshot(`
        [
          "КП Шелково",
          "КП Лесное",
        ]
      `);
  });

  it.each([false, true])(
    'reads preference after delayed initialization and keeps the last filter with reduce=%s',
    async (reduce) => {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      let currentReduce = !reduce;
      vi.spyOn(preference, 'matches', 'get').mockImplementation(() => currentReduce);
      vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
      const ready = Promise.withResolvers<void>();
      let reads = 0;
      Object.defineProperty(mockYandexMaps, 'ready', {
        configurable: true,
        get: () => (++reads === 1 ? Promise.resolve() : ready.promise)
      });
      const { rerender } = render(SettlementMap, {
        props: { settlements: mockSettlements, startFromMoscow: true, fitRevision: 0 }
      });
      await waitFor(() => expect(reads).toBe(2));
      await rerender({ settlements: [mockSettlements[0]], fitRevision: 1 });
      await rerender({ settlements: [mockSettlements[1]], fitRevision: 2 });
      await rerender({ settlements: [mockSettlements[2]], fitRevision: 3 });
      expect(mockMap.update).not.toHaveBeenCalled();
      currentReduce = reduce;
      ready.resolve();
      await waitFor(() => expect(mockMap.update).toHaveBeenCalled());
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      for (const [update] of mockMap.update.mock.calls) {
        expect(update.location).toEqual({
          center: [37.1, 55.78],
          zoom: 12,
          duration: reduce ? 0 : 250
        });
      }
      expect(mockYandexMaps.YMap).toHaveBeenCalledOnce();
      expect(markers.map((marker) => marker.title)).toMatchInlineSnapshot(`
      [
        "Усадьбы Истра",
      ]
    `);
    }
  );

  it.each([false, true])('filters through the real explorer with reduce=%s', async (reduce) => {
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const media = matchMedia(query);
      vi.spyOn(media, 'matches', 'get').mockReturnValue(
        query === '(prefers-reduced-motion: reduce)' && reduce
      );
      return media;
    });
    const previousUrl = window.location.href;
    window.history.replaceState({}, '', '/815/compare/');
    try {
      const { container, getByTestId } = render(SettlementsExplorer, {
        props: {
          settlements: mockSettlements.map((settlement) => ({
            slug: settlement.slug,
            name: settlement.name,
            shortName: settlement.shortName,
            rating: 70,
            isBaseline: settlement.isBaseline,
            managementCompany: settlement.companyText,
            location: { lat: settlement.lat, lng: settlement.lng, district: 'Истринский район' },
            tariff: {
              normalizedPerSotkaMonth: settlement.normalizedTariff,
              normalizedIsEstimate: false
            }
          })),
          comparisons: Object.fromEntries(
            mockSettlements.map((settlement) => [
              settlement.slug,
              {
                tariffDelta: settlement.normalizedTariff - 120,
                tariffDeltaPercent: ((settlement.normalizedTariff - 120) / 120) * 100,
                isCheaper: settlement.normalizedTariff < 120
              }
            ])
          ),
          stats: {
            shelkovoTariff: 120,
            medianTariff: 120,
            peerMedianTariff: 120,
            meanTariff: 350 / 3,
            minTariff: 80,
            maxTariff: 150,
            shelkovoRank: 2,
            totalSettlements: 3,
            cheaperCount: 1,
            moreExpensiveCount: 1,
            shelkovoVsMedianPercent: 0,
            shelkovoVsPeerMedianPercent: 0,
            shelkovoVsMeanPercent: 3
          }
        }
      });
      await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
      expect(markers).toHaveLength(mockSettlements.length);
      mockMap.update.mockClear();
      await fireEvent.click(getByTestId('price-cheaper'));
      await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
      expect(
        [...container.querySelectorAll('[data-testid="settlement-card"] h3')].map((heading) =>
          heading.textContent?.trim()
        )
      ).toMatchInlineSnapshot(`
        [
          "Лесное",
        ]
      `);
      expect(mockMap.removeChild.mock.calls.map(([marker]) => marker.el.title).sort())
        .toMatchInlineSnapshot(`
          [
            "КП Шелково",
            "Усадьбы Истра",
          ]
        `);
      expect(mockMap.update.mock.calls[0]?.[0].location).toEqual({
        center: [37.2, 55.85],
        zoom: 12,
        duration: reduce ? 0 : 250
      });
    } finally {
      window.history.replaceState({}, '', previousUrl);
    }
  });

  it('keeps the ordinary autofit duration when matchMedia is unavailable', async () => {
    vi.stubGlobal('matchMedia', undefined);
    render(SettlementMap, {
      props: { settlements: [mockSettlements[1]], startFromMoscow: true, fitRevision: 1 }
    });
    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    expect(mockMap.update.mock.calls[0]?.[0].location.duration).toBe(250);
  });

  it('applies a filter revision that advanced before the map mounted', async () => {
    render(SettlementMap, {
      props: {
        settlements: [mockSettlements[1]],
        startFromMoscow: true,
        fitRevision: 1
      }
    });

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    expect(mockMap.update.mock.calls[0]?.[0]).toMatchInlineSnapshot(`
      {
        "location": {
          "center": [
            37.2,
            55.85,
          ],
          "duration": 250,
          "zoom": 12,
        },
        "margin": [
          0,
          0,
          0,
          0,
        ],
      }
    `);
  });

  it('retries a pending autofit after transient map initialization failure', async () => {
    mockYandexMaps.YMap.mockImplementationOnce(function YMap() {
      throw new Error('Transient map initialization failure');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { getByRole } = render(SettlementMap, {
      props: {
        settlements: [mockSettlements[1]],
        startFromMoscow: true,
        fitRevision: 1
      }
    });

    const retry = await waitFor(() => getByRole('button', { name: 'Попробовать снова' }));
    expect(mockMap.update).not.toHaveBeenCalled();

    await fireEvent.click(retry);

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
  });

  it('creates one map when synchronization overlaps initialization', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockMap.update.mockImplementationOnce(() => {
      throw new Error('Transient map update failure');
    });
    let readyReads = 0;
    let resolveInitialization: (() => void) | undefined;
    const initializationReady = new Promise<void>((resolve) => {
      resolveInitialization = resolve;
    });
    Object.defineProperty(mockYandexMaps, 'ready', {
      configurable: true,
      get: () => {
        readyReads += 1;
        return readyReads === 1 ? Promise.resolve() : initializationReady;
      }
    });
    const { queryByRole } = render(SettlementMap, {
      props: {
        settlements: mockSettlements,
        startFromMoscow: true,
        fitRevision: 1
      }
    });
    await waitFor(() => expect(readyReads).toBe(2));
    if (!resizeMap) {
      throw new Error('Expected map resize observer');
    }

    vi.useFakeTimers();
    resizeMap();
    await vi.runAllTimersAsync();
    expect(mockYandexMaps.YMap).not.toHaveBeenCalled();
    expect(readyReads).toBe(2);
    resolveInitialization?.();
    await vi.runAllTimersAsync();

    expect(mockYandexMaps.YMap).toHaveBeenCalledOnce();
    expect(queryByRole('button', { name: 'Попробовать снова' })).toBeNull();
  });

  it('retries a failed resize autofit and clears the error', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { getByRole, queryByRole } = render(SettlementMap, {
      props: {
        settlements: mockSettlements,
        startFromMoscow: true,
        fitRevision: 1
      }
    });
    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    mockMap.update.mockClear();
    mockMap.update.mockImplementationOnce(() => {
      throw new Error('Transient map update failure');
    });
    if (!resizeMap) {
      throw new Error('Expected map resize observer');
    }

    resizeMap();
    const retry = await waitFor(() => getByRole('button', { name: 'Попробовать снова' }));

    await fireEvent.click(retry);

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledTimes(2));
    expect(queryByRole('button', { name: 'Попробовать снова' })).toBeNull();
  });

  it('refits filtered markers after the map container resizes', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    render(SettlementMap, {
      props: {
        settlements: mockSettlements,
        startFromMoscow: true,
        fitRevision: 1
      }
    });

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
    mockMap.update.mockClear();

    if (!resizeMap) {
      throw new Error('Expected map resize observer');
    }
    resizeMap();

    await waitFor(() => expect(mockMap.update).toHaveBeenCalledOnce());
  });

  it('uses dynamic gradient for non-baseline markers', async () => {
    render(SettlementMap, {
      props: {
        settlements: [
          {
            slug: 'base',
            name: 'База',
            shortName: 'База',
            lat: 55.8,
            lng: 37.1,
            normalizedTariff: 640,
            isBaseline: true
          },
          {
            slug: 'low',
            name: 'Низкий',
            shortName: 'Низкий',
            lat: 55.81,
            lng: 37.11,
            normalizedTariff: 495,
            isBaseline: false
          },
          {
            slug: 'high',
            name: 'Высокий',
            shortName: 'Высокий',
            lat: 55.82,
            lng: 37.12,
            normalizedTariff: 815,
            isBaseline: false
          }
        ]
      }
    });

    await waitFor(() => {
      expect(markers.length).toBe(3);
    });

    expect(markers[0]?.style.background).toBe('#064b08');
    expect(markers[1]?.style.background).not.toBe(markers[2]?.style.background);
  });

  it('uses neutral color when all non-baseline tariffs are equal', async () => {
    render(SettlementMap, {
      props: {
        settlements: [
          {
            slug: 'base',
            name: 'База',
            shortName: 'База',
            lat: 55.8,
            lng: 37.1,
            normalizedTariff: 700,
            isBaseline: true
          },
          {
            slug: 'same-1',
            name: 'Одинаковый 1',
            shortName: 'Одинаковый 1',
            lat: 55.81,
            lng: 37.11,
            normalizedTariff: 700,
            isBaseline: false
          },
          {
            slug: 'same-2',
            name: 'Одинаковый 2',
            shortName: 'Одинаковый 2',
            lat: 55.82,
            lng: 37.12,
            normalizedTariff: 700,
            isBaseline: false
          }
        ]
      }
    });

    await waitFor(() => {
      expect(markers.length).toBe(3);
    });

    expect(markers[0]?.style.background).toBe('#064b08');
    expect(markers[1]?.style.background).toBe('#6a502e');
    expect(markers[2]?.style.background).toBe('#6a502e');
  });

  it('updates markers and recenters on settlements change', async () => {
    const { rerender } = render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    await waitFor(() => {
      expect(mockYandexMaps.YMapMarker).toHaveBeenCalledTimes(3);
    });

    await rerender({ settlements: [mockSettlements[0]] });

    await waitFor(() => {
      expect(mockYandexMaps.YMapMarker).toHaveBeenCalledTimes(3);
      expect(mockMap.removeChild).toHaveBeenCalledTimes(2);
      expect(mockMap.update).toHaveBeenCalled();
    });
  });

  it('resyncs after Astro client navigation finishes', async () => {
    render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    await waitFor(() => {
      expect(markers.length).toBe(mockSettlements.length);
    });

    mockMap.update.mockClear();
    document.dispatchEvent(new Event('astro:page-load'));

    await waitFor(() => {
      expect(mockMap.update).toHaveBeenCalled();
    });
  });

  it('preserves Yandex Maps styles without copying executed scripts', () => {
    render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    const script = document.createElement('script');
    script.dataset.yandexMapsApi = 'true';
    document.head.appendChild(script);

    const style = document.createElement('style');
    style.dataset.yandexMapsTest = 'true';
    style.textContent = '.ymaps3--map { display: block; }';
    document.head.appendChild(style);

    const newDocument = document.implementation.createHTMLDocument();
    const event = Object.assign(new Event('astro:before-swap'), {
      newDocument
    });
    document.dispatchEvent(event);

    expect(newDocument.head.querySelector('script')).toBeNull();
    expect(newDocument.head.querySelector('style')?.textContent).toContain('ymaps3--map');
  });

  it('handles empty settlements array gracefully', () => {
    const { container } = render(SettlementMap, {
      props: { settlements: [] }
    });

    // Контейнер должен рендериться без падения.
    expect(container.querySelector('[data-testid="settlement-map"]')).toBeTruthy();
  });

  it('moves focus into a keyboard-opened popup and restores it on close', async () => {
    const { container, getByRole } = render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    await waitFor(() => {
      expect(markers.length).toBe(mockSettlements.length);
    });

    const marker = markers[1];
    if (marker) {
      container.append(marker);
    }

    expect({
      ariaExpanded: marker?.getAttribute('aria-expanded'),
      ariaLabel: marker?.getAttribute('aria-label'),
      tabIndex: marker?.tabIndex,
      tagName: marker?.tagName,
      type: marker?.getAttribute('type')
    }).toMatchInlineSnapshot(`
      {
        "ariaExpanded": "false",
        "ariaLabel": "Показать данные о поселке «КП Лесное»",
        "tabIndex": 0,
        "tagName": "BUTTON",
        "type": "button",
      }
    `);

    marker?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));

    await waitFor(() => {
      expect(container.querySelector('[data-testid="map-popup"]')).toBeTruthy();
      expect(container.textContent).toContain('Лесное');
      expect(container.textContent).toContain('УК Лесное');
    });

    const link = container.querySelector<HTMLAnchorElement>('[data-testid="map-popup-link"]');
    expect(link?.getAttribute('href')).toContain('/settlements/lesnoe/');
    await waitFor(() => {
      expect(document.activeElement).toBe(link);
      expect(marker?.getAttribute('aria-expanded')).toBe('true');
    });

    const close = getByRole('button', { name: 'Закрыть попап' });
    expect(close.getAttribute('type')).toBe('button');
    close.click();

    await waitFor(() => {
      expect(document.activeElement).toBe(marker);
      expect(marker?.getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('renders fallback message when API is unavailable', async () => {
    vi.useFakeTimers();
    delete (window as { ymaps3?: unknown }).ymaps3;
    const loadedScript = document.createElement('script');
    loadedScript.dataset.yandexMapsApi = 'true';
    loadedScript.dataset.loaded = 'true';
    document.head.appendChild(loadedScript);

    const { container, getByRole, queryByRole } = render(SettlementMap, {
      props: { settlements: mockSettlements }
    });

    // The real loader starts a layout wait even when SDK loading fails.
    await vi.runAllTimersAsync();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    expect(container.textContent).toMatch(
      /API ключ не настроен|Не удалось загрузить карту|Yandex Maps API не доступен/
    );

    Object.defineProperty(window, 'ymaps3', {
      value: mockYandexMaps,
      writable: true,
      configurable: true
    });
    await fireEvent.click(getByRole('button', { name: 'Попробовать снова' }));

    await waitFor(() => {
      expect(mockYandexMaps.YMapMarker).toHaveBeenCalledTimes(mockSettlements.length);
      expect(queryByRole('button', { name: 'Попробовать снова' })).toBeNull();
    });
  });
});
