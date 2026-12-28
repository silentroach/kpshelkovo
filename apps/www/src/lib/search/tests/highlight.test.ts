// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';

import { SEARCH_QUERY_MAX_LENGTH } from '../client.types';
import { highlightSearchTerms, SEARCH_HIGHLIGHT_CLASS } from '../highlight';

const highlights = () =>
  Array.from(
    document.querySelectorAll(`mark.${SEARCH_HIGHLIGHT_CLASS}`),
    (mark) => mark.textContent
  );

afterEach(() => {
  document.body.replaceChildren();
  history.replaceState({}, '', '/');
});

describe('search result highlighting', () => {
  it('highlights both adaptive views and skips ignored text and navigation', async () => {
    document.body.innerHTML =
      '<nav>Газ</nav>' +
      '<section data-pagefind-body>' +
      '<div data-pagefind-ignore="all" data-search-adaptive-copy>' +
      '<span>Газ</span><span data-pagefind-ignore><b>Газ</b></span></div>' +
      '<span data-pagefind-ignore>Газ</span></section>' +
      '<section data-pagefind-body>газ</section>';

    await highlightSearchTerms(location.href, 'газ');

    expect(highlights()).toEqual(['Газ', 'газ']);
  });

  it('replaces search marks in the same document and keeps authored marks', async () => {
    document.body.innerHTML =
      '<main data-pagefind-body>Газ, вода, счётчик <mark>цена</mark></main>';
    await highlightSearchTerms(location.href, 'газ');
    expect(highlights()).toEqual(['Газ']);

    await highlightSearchTerms(location.href, '"вода счётчик"');

    expect(highlights()).toEqual(['вода', 'счётчик']);
    expect(document.querySelector('mark:not([class])')?.textContent).toBe('цена');
  });

  it('highlights each match once even when terms overlap or differ only in case', async () => {
    document.body.innerHTML = '<main data-pagefind-body>Тариф и расчёт тарифа</main>';

    await highlightSearchTerms(location.href, 'тариф Тариф тарифа');

    expect(highlights()).toEqual(['Тариф', 'тарифа']);
  });

  it('ignores single letters and excessive queries', async () => {
    document.body.innerHTML = '<main data-pagefind-body>Я вижу воду</main>';
    await highlightSearchTerms(location.href, 'я воду');
    expect(highlights()).toEqual(['воду']);

    await highlightSearchTerms(location.href, `воду ${'x'.repeat(SEARCH_QUERY_MAX_LENGTH)}`);
    expect(highlights()).toEqual([]);
    await highlightSearchTerms(
      location.href,
      `воду ${Array.from({ length: 20 }, (_, i) => `x${i}`).join(' ')}`
    );
    expect(highlights()).toEqual([]);
  });

  it('ignores a late import after navigating away', async () => {
    document.body.innerHTML = '<main data-pagefind-body>Газ</main>';
    const highlighting = highlightSearchTerms(location.href, 'газ');
    history.replaceState({}, '', '/second/');
    await highlighting;

    expect(highlights()).toEqual([]);
  });
});
