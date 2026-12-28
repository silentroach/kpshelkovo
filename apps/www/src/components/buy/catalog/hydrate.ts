import { hydrate, tick, unmount } from 'svelte';

import { decodeSnapshot } from '@/components/buy/data/decode-snapshot';
import type { BuySnapshot } from '@/components/buy/data/types';
import { PARCEL_PARTS } from '@/lib/parcels/schema';
import { highlightSearchTerms } from '@/lib/search/highlight';

import Catalog from './Catalog.svelte';

document.addEventListener('astro:page-load', () => {
  const target = document.querySelector<HTMLElement>('[data-buy-catalog]');
  const url = target?.dataset.buyCatalog;
  const integrity = target?.dataset.integrity;
  const error = document.querySelector<HTMLElement>('[data-buy-error]');
  const retry = error?.querySelector('button');
  if (!target || !url || !integrity || !error || !retry) {
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  let catalog: ReturnType<typeof Catalog> | undefined;

  const load = async () => {
    retry.disabled = true;
    try {
      // Схему проверили на сборке. Загружаем именно тот снимок, из которого собран HTML.
      const response = await fetch(url, {
        signal,
        integrity,
        cache: error.hidden ? 'default' : 'reload'
      });
      if (!response.ok) {
        throw new Error(`Catalog: ${response.status}`);
      }
      const snapshot: BuySnapshot = await response.json();
      if (signal.aborted) {
        return;
      }
      const rows = decodeSnapshot(snapshot);
      const part = PARCEL_PARTS.find((value) => value === target.dataset.part);
      if (target.dataset.part !== undefined && !part) {
        throw new Error('Unknown catalog part');
      }
      catalog = hydrate(Catalog, { target, props: { rows, part } });
      if (!error.hidden) {
        target.querySelector('h1')?.focus();
      }
      error.hidden = true;
      // Pagefind меняет текстовые узлы. Дождёмся гидратации и записи фильтров в URL.
      await tick();
      if (!signal.aborted) {
        void highlightSearchTerms(location.href).catch(() => {});
      }
    } catch {
      if (signal.aborted) {
        return;
      }
      error.hidden = false;
      retry.disabled = false;
    }
  };

  retry.addEventListener('click', load, { signal });
  document.addEventListener(
    'astro:before-swap',
    () => {
      controller.abort();
      if (catalog) {
        void unmount(catalog);
      }
    },
    { once: true }
  );
  void load();
});
