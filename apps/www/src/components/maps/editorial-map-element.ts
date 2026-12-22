import type { LngLat, Margin, YMap, YMapLocationRequest } from '@yandex/ymaps3-types';

import type { EditorialParcelLabel } from '@/lib/geometry/editorial-map-labels.types';
import type { EditorialFeatureCollection } from '@/lib/geometry/editorial-types';
import { createYandexMap } from '@/lib/yandex-maps/create-map';
import { createOpenMapsControl } from '@/lib/yandex-maps/open-maps-control';
import { installYandexMapsRuntimeHeadPersistence, loadYandexMaps } from '@/lib/yandex-maps/runtime';

import { createEditorialMapObjects, getEditorialMapBounds } from './editorial-map';
import { createEditorialParcelLabels } from './editorial-parcel-labels';
import { installMapPreviewGestures } from './map-gestures';

const MAP_MARGIN: Margin = [32, 32, 64, 32];

export class EditorialMapElement extends HTMLElement {
  private generation = 0;
  private map?: YMap;
  private gestures?: AbortController;
  private observer?: MutationObserver;
  private canvas?: HTMLElement;
  private clearParcelLabels?: () => void;
  private updateParcelLabels: (zoom: number) => void = () => {};

  public connectedCallback(): void {
    installYandexMapsRuntimeHeadPersistence();
    const generation = ++this.generation;
    this.setAttribute('role', 'group');
    this.setAttribute('aria-label', 'Карта');
    const canvas = document.createElement('div');
    canvas.className = 'editorial-map__canvas';
    const status = document.createElement('span');
    status.className = 'editorial-map__status';
    status.setAttribute('role', 'status');
    status.hidden = true;
    this.replaceChildren(canvas, status);
    this.canvas = canvas;
    void this.initialize(generation, canvas, status);
  }

  private async initialize(
    generation: number,
    canvas: HTMLElement,
    status: HTMLElement
  ): Promise<void> {
    const current = (): boolean => this.isConnected && this.generation === generation;
    try {
      const source = this.dataset.geometry;
      if (!source) {
        throw new Error('Missing map data');
      }
      const collection = JSON.parse(source) as EditorialFeatureCollection;
      const bounds = getEditorialMapBounds(collection);
      if (!bounds) {
        throw new Error('Empty map bounds');
      }
      await loadYandexMaps();
      if (!current()) {
        return;
      }
      const maps = window.ymaps3;
      if (!maps) {
        throw new Error('Yandex Maps API is unavailable');
      }

      const frame: YMapLocationRequest = { bounds, duration: 0 };
      const { map } = createYandexMap(maps, canvas, {
        location: frame,
        margin: MAP_MARGIN,
        behaviors: ['pinchZoom'],
        copyrightsPosition: 'bottom right',
        distributionPosition: 'top right'
      });
      this.map = map;
      this.gestures = installMapPreviewGestures(this, map);
      for (const object of createEditorialMapObjects(maps, collection)) {
        map.addChild(object);
      }
      const labelSource = this.dataset.parcelLabels;
      const parcelLabels = labelSource
        ? (JSON.parse(labelSource) as readonly EditorialParcelLabel[])
        : [];
      const parcelLabelLayer = createEditorialParcelLabels(maps, map, parcelLabels);
      this.clearParcelLabels = parcelLabelLayer.destroy;
      this.updateParcelLabels = parcelLabelLayer.update;
      this.updateParcelLabels(map.zoom);

      let selected: { readonly center: LngLat; readonly zoom: number } | undefined;
      map.addChild(
        new maps.YMapListener({
          onActionStart: ({ location }) => {
            if (this.map !== map) {
              return;
            }
            selected = { center: [...location.center], zoom: location.zoom };
          },
          onUpdate: ({ location, mapInAction }) => {
            if (this.map !== map) {
              return;
            }
            this.updateParcelLabels(location.zoom);
            if (!selected || !mapInAction) {
              return;
            }
            selected = { center: [...location.center], zoom: location.zoom };
          },
          onActionEnd: ({ location }) => {
            if (this.map !== map || !selected) {
              return;
            }
            selected = { center: [...location.center], zoom: location.zoom };
          },
          onResize: ({ size }) => {
            if (this.map !== map || !size.x || !size.y) {
              return;
            }
            try {
              map.update({
                location: selected
                  ? {
                      center: selected.center,
                      zoom: selected.zoom,
                      duration: 0
                    }
                  : { bounds: [[...bounds[0]], [...bounds[1]]], duration: 0 },
                margin: MAP_MARGIN
              });
            } catch {
              this.fail(status);
            }
          }
        })
      );
      if (this.map !== map) {
        return;
      }

      const labelAttribution = (): void => {
        if (this.map !== map) {
          return;
        }
        const logo = canvas.querySelector('.ymaps3--map-copyrights__logo');
        if (!logo) {
          return;
        }
        logo.setAttribute('aria-label', 'Яндекс Карты');
        this.observer?.disconnect();
        this.observer = undefined;
      };
      this.observer = new MutationObserver(labelAttribution);
      this.observer.observe(canvas, { childList: true, subtree: true });
      labelAttribution();

      const control = await createOpenMapsControl(maps, 'top right');
      if (!current() || this.map !== map) {
        return;
      }
      map.addChild(control);
    } catch {
      if (current()) {
        this.fail(status);
      }
    }
  }

  private fail(status: HTMLElement): void {
    this.clearMap();
    status.textContent = 'Карта не загрузилась.';
    status.hidden = false;
  }

  private clearMap(): void {
    this.clearParcelLabels?.();
    this.clearParcelLabels = undefined;
    this.updateParcelLabels = () => {};
    this.gestures?.abort();
    this.gestures = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.map?.destroy();
    this.map = undefined;
    this.canvas?.replaceChildren();
  }

  public disconnectedCallback(): void {
    ++this.generation;
    this.clearMap();
    this.canvas = undefined;
  }
}

if (!customElements.get('editorial-map')) {
  customElements.define('editorial-map', EditorialMapElement);
}
