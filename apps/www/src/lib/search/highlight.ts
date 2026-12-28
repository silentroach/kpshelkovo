import { SEARCH_QUERY_MAX_LENGTH } from './client.types';

export const SEARCH_HIGHLIGHT_CLASS = 'search-highlight';
const searchHighlightMaxTerms = 20;

export const highlightSearchTerms = async (href: string, query: string): Promise<void> => {
  const bodies = document.querySelectorAll('[data-pagefind-body]');
  if (location.href !== href || !bodies.length) {
    return;
  }

  const { default: Mark } = await import('mark.js');
  if (location.href !== href || !bodies[0].isConnected) {
    return;
  }

  const marker = new Mark(bodies);
  // Переход к якорю той же страницы сохраняет DOM с предыдущей подсветкой.
  marker.unmark({ className: SEARCH_HIGHLIGHT_CLASS });
  const terms = query
    .toLowerCase()
    .split(/\s+/u)
    .map((term) => term.replace(/^\p{P}+|\p{P}+$/gu, ''));
  const words = [...new Set(terms.filter((word) => Array.from(word).length > 1))];
  if (
    !words.length ||
    words.length > searchHighlightMaxTerms ||
    Array.from(query).length > SEARCH_QUERY_MAX_LENGTH
  ) {
    return;
  }

  marker.mark(words, {
    className: SEARCH_HIGHLIGHT_CLASS,
    separateWordSearch: false,
    exclude: [
      `mark.${SEARCH_HIGHLIGHT_CLASS}`,
      // Обе версии адаптивной справки показывают один индексируемый текст.
      '[data-pagefind-ignore]:not([data-search-adaptive-copy])',
      '[data-pagefind-ignore]:not([data-search-adaptive-copy]) *'
    ]
  });
};
