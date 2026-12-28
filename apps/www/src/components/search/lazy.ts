import { navigate } from 'astro:transitions/client';
import { flushSync, hydrate, unmount } from 'svelte';

import { highlightSearchTerms } from '@/lib/search/highlight';

import { SEARCH_DIALOG_OPEN_EVENT } from './search-dialog.events';
import SearchDialog from './SearchDialog.svelte';

let component: Record<string, unknown> | undefined;

const unmountSearchDialog = (): void => {
  if (!component) {
    return;
  }

  void unmount(component);
  component = undefined;
};

document.addEventListener('astro:before-swap', unmountSearchDialog);

const openResult = async (link: HTMLAnchorElement, query: string): Promise<void> => {
  const href = link.href;
  await navigate(href, { sourceElement: link });
  await highlightSearchTerms(href, query).catch(() => {});
};

export const openSearchDialog = (
  root: HTMLElement,
  opener: HTMLElement,
  initialQuery: string
): void => {
  if (!component) {
    component = hydrate(SearchDialog, {
      target: root,
      props: { initialQuery, openResult }
    });
    flushSync();
    root.setAttribute('data-search-dialog-hydrated', '');
  }

  document.dispatchEvent(new CustomEvent(SEARCH_DIALOG_OPEN_EVENT, { detail: opener }));
};
