import { SEARCH_QUERY_MAX_LENGTH } from './client.types';
import type {
  PagefindHighlightConstructor,
  PagefindHighlightLoader,
  PagefindHighlightModule
} from './highlight.types';

export const SEARCH_HIGHLIGHT_PARAM = 'h';
export const SEARCH_HIGHLIGHT_CLASS = 'search-highlight';

const pagefindHighlightEntrypoint = '/search/pagefind-highlight.js';
const searchHighlightMaxTerms = 20;

export const normalizeSearchHighlightQuery = (search: string): string => {
  const rawValues = new URLSearchParams(search).getAll(SEARCH_HIGHLIGHT_PARAM);
  const values = [...new Set(rawValues.filter((value) => Array.from(value).length > 1))];
  const combinedLength = Array.from(values.join(' ')).length;
  if (
    !values.length ||
    values.length > searchHighlightMaxTerms ||
    combinedLength > SEARCH_QUERY_MAX_LENGTH ||
    rawValues.some((value) => !value.trim())
  ) {
    return '';
  }

  const params = new URLSearchParams();
  values.forEach((value) => params.append(SEARCH_HIGHLIGHT_PARAM, value));

  return `?${params.toString()}`;
};

const loadGeneratedPagefindHighlight = async (): Promise<PagefindHighlightConstructor> => {
  const pagefindHighlight: PagefindHighlightModule = await import(
    /* @vite-ignore */ pagefindHighlightEntrypoint
  );

  return pagefindHighlight.default;
};

export const highlightSearchTerms = async (
  href: string,
  loadPagefindHighlight: PagefindHighlightLoader = loadGeneratedPagefindHighlight
): Promise<void> => {
  const url = new URL(href);
  const query = normalizeSearchHighlightQuery(url.search);
  if (!query) {
    return;
  }

  const body = document.body;
  const PagefindHighlight = await loadPagefindHighlight();
  if (
    document.body !== body ||
    location.pathname !== url.pathname ||
    normalizeSearchHighlightQuery(location.search) !== query
  ) {
    return;
  }

  new PagefindHighlight({
    addStyles: false,
    highlightParam: SEARCH_HIGHLIGHT_PARAM,
    markOptions: {
      className: SEARCH_HIGHLIGHT_CLASS,
      // Alternate authored views are excluded from indexing, not highlighting.
      exclude: [
        '[data-pagefind-ignore]:not([data-search-adaptive-copy])',
        '[data-pagefind-ignore]:not([data-search-adaptive-copy]) *'
      ]
    }
  });
};
