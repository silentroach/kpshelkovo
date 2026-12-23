import { cleanup } from '@testing-library/svelte';
import { afterEach, beforeAll, beforeEach } from 'vitest';

const createYmapsMock = (): unknown => ({
  ready: Promise.resolve(),
  YMap: class {
    public addChild(): void {}
    public removeChild(): void {}
    public update(): void {}
    public destroy(): void {}
  },
  YMapDefaultSchemeLayer: class {},
  YMapDefaultFeaturesLayer: class {},
  YMapMarker: class {
    public update(): void {}
  }
});

const ensureYmapsMock = (): void => {
  Object.defineProperty(window, 'ymaps3', {
    value: createYmapsMock(),
    writable: true,
    configurable: true
  });
};

beforeAll(() => {
  const appendChild = HTMLHeadElement.prototype.appendChild;

  HTMLHeadElement.prototype.appendChild = function appendChildForTests<T extends Node>(node: T): T {
    if (node instanceof HTMLScriptElement && node.src.includes('api-maps.yandex.ru')) {
      ensureYmapsMock();
      // The global Event constructor can change before the timer fires.
      const loadEvent = new Event('load');
      window.setTimeout(() => {
        node.dataset.loaded = 'true';
        node.dispatchEvent(loadEvent);
      }, 0);
      return node;
    }

    return appendChild.call(this, node) as T;
  };
});

beforeEach(() => {
  ensureYmapsMock();
});

afterEach(() => {
  cleanup();
  delete (window as { ymaps3?: unknown }).ymaps3;
});
