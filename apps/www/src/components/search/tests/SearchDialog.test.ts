import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createPagefindSearchClient } from '@/lib/search/client';
import type { PagefindRuntime, PagefindSearchResponse } from '@/lib/search/client.internal.types';
import type { SearchClient, SearchResponse, SearchResult } from '@/lib/search/client.types';
import { SearchResultLoadError } from '@/lib/search/result-load-error';

import { SEARCH_DIALOG_OPEN_EVENT } from '../search-dialog.events';
import SearchDialog from '../SearchDialog.svelte';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly reject: (reason?: unknown) => void;
  readonly resolve: (value: T) => void;
}

const SEARCH_DEBOUNCE_MS = 150;

const deferred = <T>(): Deferred<T> => {
  let rejectPromise: (reason?: unknown) => void = () => {};
  let resolvePromise: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve, reject) => {
    rejectPromise = reject;
    resolvePromise = resolve;
  });

  return { promise, reject: rejectPromise, resolve: resolvePromise };
};

const resultAt = (index: number): SearchResult => ({
  url: `/news/result-${index}/`,
  title: `Результат ${index}`,
  section: {
    id: 'news',
    label: 'Новости'
  },
  publishedAt: index === 1 ? '2026-08-14' : undefined,
  excerptHtml:
    index === 1 ? 'Совпало <mark>слово</mark> и &lt;script&gt;alert(1)&lt;/script&gt;' : undefined,
  subResults: []
});

const readyResponse = (
  query: string,
  results: readonly SearchResult[],
  total = results.length,
  searchQuery = query
): SearchResponse => ({
  state: 'ready',
  query,
  searchQuery,
  results,
  total
});

const addOpener = (label: string): HTMLButtonElement => {
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.textContent = label;
  opener.dataset.searchTrigger = '';
  opener.dataset.searchTestOpener = '';
  document.body.append(opener);

  return opener;
};

const requestOpen = async (opener: HTMLElement): Promise<void> => {
  await fireEvent(document, new CustomEvent(SEARCH_DIALOG_OPEN_EVENT, { detail: opener }));
};

const dialogFrom = (container: HTMLElement): HTMLDialogElement => {
  const dialog = container.querySelector('dialog');
  if (!(dialog instanceof HTMLDialogElement)) {
    throw new Error('Search dialog was not rendered');
  }

  return dialog;
};

const enterDebouncedQuery = async (input: HTMLElement, value: string): Promise<void> => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await fireEvent.input(input, { target: { value } });
  vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  vi.useRealTimers();
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.siteMetrikaId;
  delete window.ym;
  document.querySelectorAll('[data-search-test-opener]').forEach((element) => element.remove());
});

describe('SearchDialog', () => {
  it.each(['retry', 'input'] as const)(
    'retries the initial batch and respects focus on %s',
    async (focusTarget) => {
      const pending = deferred<SearchResponse | undefined>();
      const error = new SearchResultLoadError(new Error('fragment failed'));
      const search = vi
        .fn<SearchClient['search']>()
        .mockRejectedValueOnce(error)
        .mockRejectedValueOnce(error)
        .mockImplementationOnce(() => pending.promise);
      const view = render(SearchDialog, { props: { client: { search } } });
      const opener = addOpener('Поиск');
      await requestOpen(opener);
      const input = view.getByRole('searchbox');
      await enterDebouncedQuery(input, 'вода');
      const retryButton = await waitFor(() => view.getByRole('button', { name: 'Повторить' }));
      expect(dialogFrom(view.container).querySelector('[aria-live]')?.textContent?.trim()).toBe(
        'Не удалось загрузить результаты поиска. Повторить'
      );
      retryButton.focus();
      await fireEvent.click(retryButton);
      await waitFor(() => expect(retryButton.getAttribute('aria-disabled')).toBe('false'));
      expect(view.getByRole('button', { name: 'Повторить' })).toBe(retryButton);
      await fireEvent.click(retryButton);
      expect(retryButton.getAttribute('aria-disabled')).toBe('true');
      expect(retryButton.hasAttribute('disabled')).toBe(false);
      expect(view.getByRole('button', { name: 'Повторить' })).toBe(retryButton);
      expect(view.getByRole('region').getAttribute('aria-busy')).toBe('true');
      expect(dialogFrom(view.container).querySelector('[aria-live]')?.textContent?.trim()).toBe(
        'Ищем по сайту'
      );
      await fireEvent.click(retryButton);
      await fireEvent.keyDown(retryButton, { key: 'Enter' });
      await fireEvent.click(retryButton, { detail: 0 });
      expect(search).toHaveBeenCalledTimes(3);
      expect(document.activeElement).toBe(retryButton);
      if (focusTarget === 'input') {
        input.focus();
      }
      pending.resolve(readyResponse('вода', [resultAt(1)]));
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
      await waitFor(() =>
        expect(document.activeElement).toBe(
          focusTarget === 'retry' ? view.getByRole('link') : input
        )
      );
      expect(view.queryByRole('button', { name: 'Повторить' })).toBeNull();
      expect((input as HTMLInputElement).value).toBe('вода');
      expect(search.mock.calls).toMatchInlineSnapshot(`
      [
        [
          "вода",
          8,
        ],
        [
          "вода",
          8,
        ],
        [
          "вода",
          8,
        ],
      ]
    `);
      await fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
      expect(document.activeElement).toBe(opener);
      expect(dialogFrom(view.container).open).toBe(false);
    }
  );

  it.each(['retry', 'close'] as const)(
    'restores focus after an empty retry only when it remained on %s',
    async (focusTarget) => {
      const pending = deferred<SearchResponse | undefined>();
      const search = vi
        .fn<SearchClient['search']>()
        .mockRejectedValueOnce(new SearchResultLoadError(new Error('fragment failed')))
        .mockImplementationOnce(() => pending.promise);
      const view = render(SearchDialog, { props: { client: { search } } });
      await requestOpen(addOpener('Поиск'));
      const input = view.getByRole('searchbox');
      await enterDebouncedQuery(input, 'вода');
      const retryButton = await waitFor(() => view.getByRole('button', { name: 'Повторить' }));
      retryButton.focus();
      await fireEvent.click(retryButton);
      const closeButton = view.getByRole('button', { name: 'Закрыть' });
      if (focusTarget === 'close') {
        closeButton.focus();
      }
      pending.resolve(readyResponse('вода', []));
      await waitFor(() => expect(view.queryByRole('button', { name: 'Повторить' })).toBeNull());
      await waitFor(() =>
        expect(document.activeElement).toBe(focusTarget === 'retry' ? input : closeButton)
      );
    }
  );

  it.each(['retry', 'existing link'] as const)(
    'preserves the first batch, stops automatic retries and respects focus on %s during retry',
    async (focusTarget) => {
      const intersections: Array<() => void> = [];
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          public readonly root = null;
          public readonly rootMargin = '0px';
          public readonly scrollMargin = '0px';
          public readonly thresholds: readonly number[] = [];
          public constructor(callback: IntersectionObserverCallback) {
            intersections.push(() =>
              callback([{ isIntersecting: true } as IntersectionObserverEntry], this)
            );
          }
          public readonly observe = vi.fn();
          public readonly disconnect = vi.fn();
          public readonly takeRecords = (): IntersectionObserverEntry[] => [];
          public readonly unobserve = vi.fn();
        }
      );
      const first = Array.from({ length: 8 }, (_, index) => resultAt(index + 1));
      const more = [...first, resultAt(9), resultAt(10)];
      const pendingFailure = deferred<SearchResponse | undefined>();
      const pendingSuccess = deferred<SearchResponse | undefined>();
      const error = new SearchResultLoadError(new Error('fragment failed'));
      const search = vi
        .fn<SearchClient['search']>()
        .mockResolvedValueOnce(readyResponse('вода', first, 10))
        .mockRejectedValueOnce(error)
        .mockImplementationOnce(() => pendingFailure.promise)
        .mockImplementationOnce(() => pendingSuccess.promise);
      const view = render(SearchDialog, { props: { client: { search } } });
      await requestOpen(addOpener('Поиск'));
      await enterDebouncedQuery(view.getByRole('searchbox'), 'вода');
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(8));
      const firstLink = view.getAllByRole('link')[0];
      if (!firstLink) {
        throw new Error('Missing first search result');
      }
      intersections[0]?.();
      const retryButton = await waitFor(() => view.getByRole('button', { name: 'Повторить' }));
      expect(view.getAllByRole('link')).toHaveLength(8);
      intersections[0]?.();
      expect(search).toHaveBeenCalledTimes(2);
      retryButton.focus();
      await fireEvent.click(retryButton);
      await fireEvent.click(retryButton);
      intersections[0]?.();
      expect(search).toHaveBeenCalledTimes(3);
      expect(view.getAllByRole('link')[0]).toBe(firstLink);
      pendingFailure.reject(error);
      await waitFor(() => expect(retryButton.getAttribute('aria-disabled')).toBe('false'));
      expect(view.getAllByRole('link')).toHaveLength(8);
      intersections[0]?.();
      expect(search).toHaveBeenCalledTimes(3);
      await fireEvent.click(retryButton);
      expect(document.activeElement).toBe(retryButton);
      if (focusTarget === 'existing link') {
        firstLink.focus();
      }
      pendingSuccess.resolve(readyResponse('вода', more, 10));
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(10));
      await waitFor(() =>
        expect(document.activeElement).toBe(
          focusTarget === 'retry' ? view.getAllByRole('link')[8] : firstLink
        )
      );
      expect(view.getAllByRole('link')[0]).toBe(firstLink);
      expect(search).toHaveBeenCalledTimes(4);
    }
  );

  it.each([
    ['change', 'resolve'],
    ['change', 'reject'],
    ['reopen', 'resolve'],
    ['reopen', 'reject']
  ] as const)('ignores an old retry %s / %s', async (action, settlement) => {
    const pending = deferred<SearchResponse | undefined>();
    const error = new SearchResultLoadError(new Error('fragment failed'));
    const search = vi
      .fn<SearchClient['search']>()
      .mockRejectedValueOnce(error)
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValue(readyResponse('новый', [resultAt(2)]));
    const view = render(SearchDialog, { props: { client: { search } } });
    const opener = addOpener('Поиск');
    await requestOpen(opener);
    const input = view.getByRole('searchbox');
    await enterDebouncedQuery(input, 'старый');
    const retryButton = await waitFor(() => view.getByRole('button', { name: 'Повторить' }));
    retryButton.focus();
    await fireEvent.click(retryButton);
    if (action === 'reopen') {
      await fireEvent.keyDown(retryButton, { key: 'Escape' });
      await requestOpen(opener);
    }
    await enterDebouncedQuery(input, action === 'reopen' ? 'старый' : 'новый');
    await waitFor(() =>
      expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-2/')
    );
    input.focus();
    if (settlement === 'reject') {
      pending.reject(error);
    } else {
      pending.resolve(readyResponse('старый', [resultAt(1)]));
    }
    await pending.promise.catch(() => {});
    expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-2/');
    expect(view.queryByRole('button', { name: 'Повторить' })).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it.each([
    [false, false, 'Начало & текст'],
    [true, false, '… Начало & текст'],
    [false, true, 'Начало & текст …'],
    [true, true, '… Начало & текст …']
  ] as const)(
    'renders confirmed primary cuts (%j, %j) without changing the section target',
    async (cutStart, cutEnd, text) => {
      const marker = '<!--pagefind-excerpt-cut-->';
      const html = '<mark>Начало</mark> &amp; <mark>текст</mark>';
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => ({
          init: async () => {},
          options: async () => {},
          preload: async () => {},
          search: async () => ({
            results: [
              {
                data: async () => ({
                  url: '/news/fragment/',
                  meta: { title: 'Страница', sectionId: 'news', sectionLabel: 'Новости' },
                  excerpt: `${cutStart ? marker : ''}${html}${cutEnd ? marker : ''}`,
                  sub_results: [{ url: '/news/fragment/#details', title: 'Начало', excerpt: html }]
                })
              }
            ]
          })
        })
      });
      const view = render(SearchDialog, { props: { client } });
      await requestOpen(addOpener('Поиск'));
      await enterDebouncedQuery(view.getByRole('searchbox'), 'два слова');
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
      const link = view.getByRole('link');
      expect({
        href: link.getAttribute('href'),
        text: link.querySelector('.result-excerpt')?.textContent,
        context: link.querySelector('.result-context')?.textContent,
        highlights: [...link.querySelectorAll('mark')].map((mark) => mark.textContent)
      }).toEqual({
        href: '/news/fragment/#details',
        text,
        context: undefined,
        highlights: ['Начало', 'текст']
      });
      expect(link.innerHTML).not.toContain(marker);
    }
  );

  it('keeps authored ellipses and escaped literal markers as safe text alongside confirmed cuts', async () => {
    const result: SearchResult = {
      url: '/news/fragment/',
      title: 'Страница',
      section: { id: 'news', label: 'Новости' },
      excerptHtml:
        '…&lt;!--pagefind-excerpt-cut--&gt;<mark>текст</mark> <mark>рядом</mark>&lt;script&gt;...',
      excerptCutStart: true,
      excerptCutEnd: true,
      subResults: []
    };
    const client: SearchClient = { search: async (query) => readyResponse(query, [result]) };
    const view = render(SearchDialog, { props: { client } });
    await requestOpen(addOpener('Поиск'));
    await enterDebouncedQuery(view.getByRole('searchbox'), 'два слова');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
    const excerpt = view.getByRole('link').querySelector('.result-excerpt');
    expect(excerpt?.textContent).toBe('… …<!--pagefind-excerpt-cut-->текст рядом<script>... …');
    expect(excerpt?.querySelector('script')).toBeNull();
    expect(excerpt?.querySelectorAll('mark')).toHaveLength(2);
  });

  it('formats raw date metadata and leaves normalized missing dates absent without rendering HTML', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
    const metadata = [
      { publishedAt: '2026-07-01' },
      { publishedAt: '2025-07-01' },
      { publishedAt: '2026-12-31T21:00:00Z' },
      {},
      { publishedAt: '' },
      { publishedAt: ' \t\n ' },
      { publishedAt: 42 },
      { publishedAt: '"><img src=x onerror=alert(1)>' }
    ] as const;
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => ({
        init: async () => {},
        options: async () => {},
        preload: async () => {},
        search: async () => ({
          results: metadata.map((meta, index) => ({
            id: `date-${index}`,
            data: async () => ({
              url: `/news/result-${index}/`,
              meta: {
                title: `Результат ${index}`,
                sectionId: 'news',
                sectionLabel: 'Новости',
                ...meta
              }
            })
          }))
        })
      })
    });
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });

    await requestOpen(opener);
    await fireEvent.input(view.getByRole('searchbox'), { target: { value: 'дата публикации' } });
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(metadata.length));

    expect(
      view.getAllByRole('link').map((link) => {
        const time = link.querySelector('time');
        return time ? `${time.dateTime}: ${time.textContent?.trim()}` : undefined;
      })
    ).toMatchInlineSnapshot(`
      [
        "2026-07-01: 1 июля",
        "2025-07-01: 1 июля 2025",
        "2026-12-31T21:00:00Z: 1 января 2027",
        undefined,
        undefined,
        undefined,
        undefined,
        ""><img src=x onerror=alert(1)>: Invalid DateTime",
      ]
    `);
    expect(view.container.querySelector('img, script')).toBeNull();
  });

  it('refreshes cached date labels after the Moscow new year in the same mounted dialog', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T20:59:59.999Z'));
    const data = ['2026-07-01', '2026-12-31T21:00:00Z'].map((publishedAt, index) =>
      vi.fn(async () => ({
        url: `/news/result-${index}/`,
        meta: {
          title: `Результат ${index}`,
          sectionId: 'news',
          sectionLabel: 'Новости',
          publishedAt
        }
      }))
    );
    const search = vi.fn<PagefindRuntime['search']>(async () => ({
      results: data.map((load, index) => ({ id: `date-${index}`, data: load }))
    }));
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => ({
        init: async () => {},
        options: async () => {},
        preload: async () => {},
        search
      })
    });
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);
    const dates = () =>
      view.getAllByRole('link').map((link) => {
        const time = link.querySelector('time');
        return time ? `${time.dateTime}: ${time.textContent?.trim()}` : undefined;
      });

    await requestOpen(opener);
    await fireEvent.input(view.getByRole('searchbox'), { target: { value: 'дата публикации' } });
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(data.length));
    const before = dates();

    await fireEvent.click(view.getByRole('button', { name: 'Закрыть' }));
    expect(dialog.open).toBe(false);
    vi.setSystemTime(new Date('2026-12-31T21:00:00Z'));
    await requestOpen(opener);
    await fireEvent.input(view.getByRole('searchbox'), { target: { value: 'дата публикации' } });
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(data.length));

    expect({
      after: dates(),
      before,
      dataCalls: data.map((load) => load.mock.calls.length),
      sameDialog: dialogFrom(view.container) === dialog,
      searches: search.mock.calls
    }).toMatchInlineSnapshot(`
      {
        "after": [
          "2026-07-01: 1 июля 2026",
          "2026-12-31T21:00:00Z: 1 января",
        ],
        "before": [
          "2026-07-01: 1 июля",
          "2026-12-31T21:00:00Z: 1 января 2027",
        ],
        "dataCalls": [
          1,
          1,
        ],
        "sameDialog": true,
        "searches": [
          [
            "дата публикации",
          ],
          [
            "дата публикации",
          ],
        ],
      }
    `);
  });

  it('counts and loads mixed results, and opens the first parcel with Enter', async () => {
    const intersections: Array<() => void> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public readonly root = null;
        public readonly rootMargin = '0px';
        public readonly scrollMargin = '0px';
        public readonly thresholds: readonly number[] = [];

        public constructor(callback: IntersectionObserverCallback) {
          intersections.push(() =>
            callback([{ isIntersecting: true } as IntersectionObserverEntry], this)
          );
        }

        public readonly observe = vi.fn();
        public readonly disconnect = vi.fn();
        public readonly takeRecords = (): IntersectionObserverEntry[] => [];
        public readonly unobserve = vi.fn();
      }
    );
    const textData = Array.from({ length: 9 }, (_, index) =>
      vi.fn(async () => ({
        url: `/news/result-${index + 1}/`,
        meta: { title: `Результат ${index + 1}`, sectionId: 'news', sectionLabel: 'Новости' }
      }))
    );
    let searchCalls = 0;
    const search = vi.fn<PagefindRuntime['search']>(async (query) => {
      searchCalls += 1;
      if (query === 'l43' || query === 'L43') {
        return {
          results: [
            ...(['SHF-L43', 'SHR-L43'] as const).map((code) => ({
              id: code,
              data: async () => ({
                raw_url: `/map/?p=${code}`,
                meta: {
                  title: code,
                  part: code === 'SHR-L43' ? 'shr' : 'shf',
                  sectionId: 'parcels'
                }
              })
            })),
            ...textData.map((data, index) => ({ id: `text-${index}`, data }))
          ]
        };
      }
      return { results: [] };
    });
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => ({
        init: async () => {},
        options: async () => {},
        preload: async () => {},
        search
      })
    });
    const opener = addOpener('Поиск');
    let view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox');
    await enterDebouncedQuery(input, 'l43');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(8));
    expect(dialog.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
      'Найдено 11 результатов'
    );
    expect(
      view
        .getAllByRole('link')
        .slice(0, 2)
        .map((link) => link.getAttribute('href'))
    ).toMatchInlineSnapshot(`
      [
        "/map/?p=SHF-L43",
        "/map/?p=SHR-L43",
      ]
    `);
    expect(searchCalls).toBe(1);
    expect(textData.filter((load) => load.mock.calls.length)).toHaveLength(6);

    intersections[0]?.();
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(11));
    expect(textData.filter((load) => load.mock.calls.length)).toHaveLength(9);
    expect(
      view.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/map/?p='))
    ).toHaveLength(2);

    const first = view.getAllByRole('link')[0];
    const activation = vi.fn((event: Event) => event.preventDefault());
    first?.addEventListener('click', activation);
    input.focus();
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(activation).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(false);

    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'L43');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(8));
    expect(searchCalls).toBe(3);

    view.unmount();
    view = render(SearchDialog, { props: { client } });
    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'L43');
    await waitFor(() =>
      expect(view.getAllByRole('link')[0]?.getAttribute('href')).toBe('/map/?p=SHF-L43')
    );
    expect(searchCalls).toBe(4);
  });

  it('ignores a stale result for the same query after close and reopen', async () => {
    const old = Promise.withResolvers<SearchResponse>();
    const search = vi
      .fn<SearchClient['search']>()
      .mockImplementationOnce(() => old.promise)
      .mockImplementation(async () =>
        readyResponse('L43', [{ ...resultAt(2), url: '/map/?p=SHR-L43' }])
      );
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client: { search } } });
    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'L43');
    await waitFor(() => expect(search).toHaveBeenCalledOnce());

    await fireEvent.click(view.getByRole('button', { name: 'Закрыть' }));
    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'L43');
    await waitFor(() =>
      expect(view.getByRole('link').getAttribute('href')).toBe('/map/?p=SHR-L43')
    );
    old.resolve(readyResponse('L43', [resultAt(1)]));
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    expect(view.getByRole('link').getAttribute('href')).toBe('/map/?p=SHR-L43');
  });

  it.each(['resolve', 'reject'] as const)(
    'reuses only the latest exact query across remounts despite an old %s',
    async (settlement) => {
      const pending = Promise.withResolvers<PagefindSearchResponse>();
      const response: PagefindSearchResponse = {
        results: [
          {
            id: 'shared',
            data: async () => ({
              url: '/news/result-1/',
              meta: { title: 'Результат', sectionId: 'news', sectionLabel: 'Новости' }
            })
          }
        ]
      };
      const search = vi
        .fn<PagefindRuntime['search']>(async () => response)
        .mockResolvedValueOnce(response)
        .mockImplementationOnce(() => pending.promise);
      const init = vi.fn(async () => {});
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => ({
          init,
          options: async () => {},
          preload: async () => {},
          search
        })
      });
      const opener = addOpener('Поиск');
      let view = render(SearchDialog, { props: { client } });
      await requestOpen(opener);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'еда');
      await waitFor(() => expect(search).toHaveBeenCalledWith('"еда"'));
      view.unmount();

      view = render(SearchDialog, { props: { client } });
      await requestOpen(opener);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'вода');
      await waitFor(() => expect(dialogFrom(view.container).dataset.searchState).toBe('results'));
      if (settlement === 'resolve') {
        pending.resolve(response);
      } else {
        pending.reject(new Error('old page exact failure'));
      }
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
      view.unmount();

      view = render(SearchDialog, { props: { client } });
      await requestOpen(opener);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'вода');
      await waitFor(() => expect(dialogFrom(view.container).dataset.searchState).toBe('results'));
      expect(search.mock.calls.filter(([query]) => query === '"вода"')).toHaveLength(1);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'еда');
      await waitFor(() =>
        expect(search.mock.calls.filter(([query]) => query === '"еда"')).toHaveLength(2)
      );
      expect(dialogFrom(view.container).dataset.searchState).toBe('results');
      expect(init).toHaveBeenCalledOnce();
    }
  );

  it('reports opening and completed searches to Yandex Metrica', async () => {
    const search = vi.fn(async (query: string) => {
      if (query === 'подать в суд тариф') {
        return readyResponse(query, [resultAt(1)], 12, 'подать суд тариф');
      }
      if (query === 'в') {
        return readyResponse(query, [], 0, '');
      }

      return readyResponse(query, [], 0);
    });
    const ym = vi.fn();
    document.documentElement.dataset.siteMetrikaId = '123';
    window.ym = ym;
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client: { search } } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await enterDebouncedQuery(input, 'подать в суд тариф');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('results'));
    await enterDebouncedQuery(input, 'в');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('empty'));
    await enterDebouncedQuery(input, 'пусто');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('empty'));

    expect(ym.mock.calls).toMatchInlineSnapshot(`
      [
        [
          123,
          "reachGoal",
          "search_open",
        ],
        [
          123,
          "reachGoal",
          "search",
          {
            "normalized_query": "подать суд тариф",
            "query": "подать в суд тариф",
            "results_count": 12,
          },
        ],
        [
          123,
          "reachGoal",
          "search",
          {
            "normalized_query": "",
            "query": "в",
            "results_count": 0,
          },
        ],
        [
          123,
          "reachGoal",
          "search",
          {
            "query": "пусто",
            "results_count": 0,
          },
        ],
      ]
    `);
  });

  it('initializes on open and preloads input without surfacing optimization failures', async () => {
    const init = vi.fn(async () => {
      throw new Error('Pagefind init failed');
    });
    const preload = vi.fn(async () => {
      throw new Error('Pagefind preload failed');
    });
    const search = vi.fn(async (query: string) => readyResponse(query, [resultAt(1)]));
    const client: SearchClient = { init, preload, search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    expect(init).not.toHaveBeenCalled();
    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await waitFor(() => expect(init).toHaveBeenCalledOnce());

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await fireEvent.input(input, { target: { value: '   ' } });
    await fireEvent.input(input, { target: { value: 'вод' } });
    await fireEvent.input(input, { target: { value: 'вода' } });

    expect(preload.mock.calls).toMatchInlineSnapshot(`
      [
        [
          "вод",
        ],
        [
          "вода",
        ],
      ]
    `);
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    vi.useRealTimers();

    await waitFor(() => expect(dialog.dataset.searchState).toBe('results'));
    expect(search).toHaveBeenCalledOnce();
    expect(search).toHaveBeenCalledWith('вода', 8);
  });

  it('opens from a delegated request and restores the exact opener', async () => {
    const search = vi.fn(async () => readyResponse('', []));
    const client: SearchClient = { search };
    const firstOpener = addOpener('Первый поиск');
    const secondOpener = addOpener('Второй поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    expect(search).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);

    await requestOpen(secondOpener);

    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(dialog.open).toBe(true);
    expect(input.getAttribute('placeholder')).toBe('Что найти?');
    expect(view.queryByRole('region', { name: 'Результаты поиска' })).toBeNull();
    expect(
      view.queryByText('Введите запрос, чтобы найти новости, статусы и справочные материалы.')
    ).toBeNull();
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.querySelector('[aria-live="polite"][aria-atomic="true"]')).toBeTruthy();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await fireEvent.input(input, { target: { value: 'отмена' } });
    await fireEvent.input(input, { target: { value: '   ' } });
    expect(dialog.dataset.searchState).toBe('initial');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    expect(search).not.toHaveBeenCalled();
    expect(dialog.dataset.searchState).toBe('initial');

    await fireEvent.input(input, { target: { value: 'закрыть' } });
    await fireEvent.keyDown(input, { key: 'Escape' });
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    vi.useRealTimers();
    expect(dialog.open).toBe(false);
    expect(search).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(secondOpener);

    await requestOpen(firstOpener);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(firstOpener);
  });

  it('keeps Tab navigation inside the dialog with and without results', async () => {
    const search = vi.fn(async (query: string) => readyResponse(query, [resultAt(1)]));
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client: { search } } });

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    const closeButton = view.getByRole('button', { name: 'Закрыть' });

    closeButton.focus();
    await fireEvent.keyDown(closeButton, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    await enterDebouncedQuery(input, 'вода');
    const resultLink = await waitFor(() => view.getByRole('link'));

    resultLink.focus();
    await fireEvent.keyDown(resultLink, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    await fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(resultLink);
  });

  it('starts the settlement comparison on a new line', async () => {
    const result: SearchResult = {
      ...resultAt(1),
      section: { id: 'compare', label: 'Сравнение поселков' },
      excerptHtml:
        '5 813 ₽/участок в месяц, это ~581 ₽/сотка в месяц. Дешевле Шелково на 234 ₽/сотка.'
    };
    const search = vi.fn(async (query: string) => readyResponse(query, [result]));
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client: { search } } });

    await requestOpen(opener);
    await enterDebouncedQuery(
      view.getByRole('searchbox', { name: 'Что найти на сайте' }),
      'ивушкино'
    );
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));

    expect(
      view.container
        .querySelector('.site-search-result-excerpt')
        ?.innerHTML.replaceAll('<!---->', '')
    ).toMatchInlineSnapshot(
      `"5 813 ₽/участок в месяц, это ~581 ₽/сотка в месяц. <br>Дешевле Шелково на 234 ₽/сотка."`
    );
  });

  it.each(['ready', 'error'] as const)(
    'handles %s progressive results and keyboard navigation',
    async (expansionState) => {
      const intersections: Array<() => void> = [];
      const observe = vi.fn();
      const disconnect = vi.fn();
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          public readonly root = null;
          public readonly rootMargin = '0px';
          public readonly scrollMargin = '0px';
          public readonly thresholds: readonly number[] = [];

          public constructor(callback: IntersectionObserverCallback) {
            intersections.push(() =>
              callback([{ isIntersecting: true } as IntersectionObserverEntry], this)
            );
          }

          public readonly disconnect = disconnect;
          public readonly observe = observe;
          public readonly takeRecords = (): IntersectionObserverEntry[] => [];
          public readonly unobserve = vi.fn();
        }
      );
      const initialPending = deferred<SearchResponse | undefined>();
      const firstExpansion = deferred<SearchResponse | undefined>();
      const secondExpansion = deferred<SearchResponse | undefined>();
      const search = vi.fn(
        (_query: string, limit?: number): Promise<SearchResponse | undefined> => {
          switch (limit) {
            case 8:
              return initialPending.promise;
            case 16:
              return firstExpansion.promise;
            case 24:
              return secondExpansion.promise;
            default:
              return Promise.reject(new Error(`Unexpected limit: ${limit}`));
          }
        }
      );
      const client: SearchClient = { search };
      const opener = addOpener('Поиск');
      const view = render(SearchDialog, { props: { client } });
      const dialog = dialogFrom(view.container);

      await requestOpen(opener);
      const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      await fireEvent.input(input, { target: { value: 'вод' } });
      await fireEvent.input(input, { target: { value: 'вода' } });

      expect(search).not.toHaveBeenCalled();
      expect(dialog.dataset.searchState).toBe('loading');
      expect(
        view.getByRole('region', { name: 'Результаты поиска' }).getAttribute('aria-busy')
      ).toBe('true');

      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
      expect(search).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      vi.useRealTimers();
      expect(search).toHaveBeenCalledOnce();
      expect(search).toHaveBeenCalledWith('вода', 8);

      initialPending.resolve(
        readyResponse(
          'вода',
          Array.from({ length: 8 }, (_, index) => resultAt(index + 1)),
          18
        )
      );

      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(8));
      const firstResult = view.getAllByRole('link')[0];
      expect(firstResult?.getAttribute('href')).toBe('/news/result-1/');
      expect(firstResult?.querySelector('time')?.dateTime).toBe('2026-08-14');
      expect(firstResult?.querySelector('mark')?.textContent).toBe('слово');
      expect(firstResult?.querySelector('script')).toBeNull();
      expect(firstResult?.tabIndex).toBe(0);
      expect(dialog.dataset.searchState).toBe('results');
      expect(dialog.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
        'Найдено 18 результатов'
      );

      const tabEvent = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Tab'
      });
      input.dispatchEvent(tabEvent);
      expect(tabEvent.defaultPrevented).toBe(false);

      expect(observe).toHaveBeenCalledOnce();
      intersections[0]?.();

      await waitFor(() => expect(search).toHaveBeenLastCalledWith('вода', 16));
      expect(view.getAllByRole('link')).toHaveLength(8);
      intersections[0]?.();
      expect(search).toHaveBeenCalledTimes(2);

      firstExpansion.resolve(
        readyResponse(
          'вода',
          Array.from({ length: 14 }, (_, index) => resultAt(index + 1)),
          18
        )
      );
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(14));

      expect(disconnect).toHaveBeenCalled();
      expect(observe).toHaveBeenCalledTimes(2);
      intersections[1]?.();
      await waitFor(() => expect(search).toHaveBeenLastCalledWith('вода', 24));
      expect(view.getAllByRole('link')).toHaveLength(14);

      if (expansionState === 'error') {
        secondExpansion.reject(new Error('Pagefind fragment failed'));
        const message = await waitFor(() =>
          view.getByText(/Не удалось загрузить остальные результаты/u)
        );
        expect(message.textContent).toContain('обновить страницу');
        expect(message.closest('[role="status"]')).toBeTruthy();
        expect(view.getAllByRole('link')).toHaveLength(14);
        expect(
          [...dialog.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))
        ).toMatchInlineSnapshot(`
        [
          "Закрыть",
        ]
      `);
        expect(observe).toHaveBeenCalledTimes(2);
        expect(search).toHaveBeenCalledTimes(3);
        await fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(document.activeElement).toBe(view.getAllByRole('link')[0]);
        await fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
        expect(dialog.open).toBe(false);
        expect(document.activeElement).toBe(opener);
        return;
      }

      secondExpansion.resolve(
        readyResponse(
          'вода',
          Array.from({ length: 16 }, (_, index) => resultAt(index + 1)),
          18
        )
      );
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(16));
      expect(observe).toHaveBeenCalledTimes(2);

      input.focus();
      await fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(view.getAllByRole('link')[0]);
      await fireEvent.keyDown(document.activeElement as HTMLElement, {
        key: 'ArrowDown'
      });
      expect(document.activeElement).toBe(view.getAllByRole('link')[1]);
      await fireEvent.keyDown(document.activeElement as HTMLElement, {
        key: 'ArrowUp'
      });
      expect(document.activeElement).toBe(view.getAllByRole('link')[0]);

      const activatedResult = view.getAllByRole('link')[0];
      const activation = vi.fn((event: Event) => event.preventDefault());
      activatedResult?.addEventListener('click', activation);
      input.focus();
      await fireEvent.keyDown(input, { key: 'Enter' });

      expect(activation).toHaveBeenCalledOnce();
      expect(dialog.open).toBe(false);
      expect(document.activeElement).not.toBe(opener);
    }
  );

  it('keeps current results visible without activating them during a refined search', async () => {
    const refinedSearch = deferred<SearchResponse | undefined>();
    const search = vi.fn((query: string): Promise<SearchResponse | undefined> =>
      query === 'вода горячая'
        ? refinedSearch.promise
        : Promise.resolve(readyResponse(query, [resultAt(1)]))
    );
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await enterDebouncedQuery(input, 'вода');
    const resultsRegion = view.getByRole('region', {
      name: 'Результаты поиска'
    });
    await waitFor(() => expect(view.getByRole('link')).toBeTruthy());

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await fireEvent.input(input, { target: { value: 'вода горячая' } });

    expect(dialog.dataset.searchState).toBe('results');
    expect(resultsRegion.getAttribute('aria-busy')).toBe('true');
    expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-1/');
    expect(view.queryByText('Ищем…')).toBeNull();

    const staleResultActivation = vi.fn((event: Event) => event.preventDefault());
    view.getByRole('link').addEventListener('click', staleResultActivation);
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(staleResultActivation).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);

    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    vi.useRealTimers();
    expect(search).toHaveBeenLastCalledWith('вода горячая', 8);
    expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-1/');

    refinedSearch.resolve(readyResponse('вода горячая', [resultAt(2)]));
    await waitFor(() =>
      expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-2/')
    );
    expect(resultsRegion.getAttribute('aria-busy')).toBe('false');
  });

  it('leaves focused result navigation native and only closes for the current tab', async () => {
    const search = vi.fn(async (query: string) => readyResponse(query, [resultAt(1)]));
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await enterDebouncedQuery(input, 'вода');
    const resultLink = await waitFor(() => view.getByRole('link'));
    resultLink.focus();

    const enterEvent = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Enter'
    });
    await fireEvent(resultLink, enterEvent);

    expect(enterEvent.defaultPrevented).toBe(false);
    expect(dialog.open).toBe(true);

    await fireEvent.click(resultLink, { ctrlKey: true });
    await fireEvent.click(resultLink, { button: 1 });
    expect(dialog.open).toBe(true);
    expect((input as HTMLInputElement).value).toBe('вода');

    const activation = vi.fn((event: Event) => event.preventDefault());
    resultLink.addEventListener('click', activation);
    await fireEvent.click(resultLink);

    expect(activation).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).not.toBe(opener);
  });

  it('leaves search keyboard handling inactive during IME composition', async () => {
    const search = vi.fn(async (query: string) => readyResponse(query, [resultAt(1)]));
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await enterDebouncedQuery(input, 'вода');
    const resultLink = await waitFor(() => view.getByRole('link'));
    const activation = vi.fn((event: Event) => event.preventDefault());
    resultLink.addEventListener('click', activation);
    input.focus();

    await fireEvent.keyDown(input, { key: 'ArrowDown', isComposing: true });
    await fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    await fireEvent.keyDown(input, { key: 'Escape', isComposing: true });

    expect(document.activeElement).toBe(input);
    expect(activation).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
  });

  it('keeps page titles while using sub-result and tag context excerpts', async () => {
    const anchoredResult: SearchResult = {
      url: '/news/long-page/',
      title: 'Основная страница',
      section: { id: 'news', label: 'Новости' },
      excerptHtml: 'Якорный <mark>фрагмент</mark>',
      subResults: [
        {
          url: '/news/long-page/#',
          title: 'Пустой якорь',
          excerptHtml: 'Этот фрагмент не подходит'
        },
        {
          url: '/news/long-page/#details',
          title: 'Юрий Кизилов в 00:26:20',
          excerptHtml: 'Якорный <mark>фрагмент</mark>'
        }
      ]
    };
    const describedResult: SearchResult = {
      url: '/status/water/',
      title: 'Статус воды',
      description: 'Описание <strong>остается текстом</strong>',
      section: { id: 'status', label: 'Статус' },
      subResults: []
    };
    const taggedResult: SearchResult = {
      url: '/news/tagged/',
      title: 'Новость с тегами',
      description: 'Это описание не должно заменить контекст тегов',
      matchContext: 'Темы новости: благоустройство, дороги.',
      section: { id: 'news', label: 'Новости' },
      subResults: []
    };
    const search = vi.fn(async (query: string) =>
      readyResponse(query, [anchoredResult, taggedResult, describedResult])
    );
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await enterDebouncedQuery(input, 'детали');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(3));

    const [anchoredLink, taggedLink, describedLink] = view.getAllByRole('link');
    expect(anchoredLink?.getAttribute('href')).toBe('/news/long-page/#details');
    expect(anchoredLink?.getAttribute('data-astro-prefetch')).toBe('false');
    expect(anchoredLink?.querySelector('h3')?.textContent?.trim()).toBe('Основная страница');
    expect({
      context: anchoredLink?.querySelector('.result-context')?.textContent,
      excerpt: anchoredLink?.querySelector('.site-search-result-excerpt')?.textContent
    }).toMatchInlineSnapshot(`
      {
        "context": "Юрий Кизилов в 00:26:20",
        "excerpt": "Якорный фрагмент",
      }
    `);
    expect(anchoredLink?.querySelector('mark')?.textContent).toBe('фрагмент');
    expect(taggedLink?.textContent).toContain('Темы новости: благоустройство, дороги.');
    expect(taggedLink?.textContent).not.toContain('Это описание не должно заменить контекст тегов');
    expect(describedLink?.textContent).toContain('Описание <strong>остается текстом</strong>');
    expect(describedLink?.querySelector('strong')).toBeNull();
  });

  it.each([
    {
      name: 'unrelated anchor',
      excerpts: ['Чужой <mark>фрагмент</mark>'],
      targets: ['#other'],
      anchored: false
    },
    {
      name: 'later matching anchor',
      excerpts: [
        'Чужой <mark>фрагмент</mark>',
        'Текст с <mark>совпадением</mark> и &lt;script&gt;'
      ],
      targets: ['#other', '#details'],
      anchored: true
    },
    {
      name: 'normalized whitespace',
      excerpts: ['  Текст\nс <mark>совпадением</mark>  и &lt;script&gt;  '],
      targets: ['#details'],
      anchored: true
    },
    {
      name: 'duplicate target',
      excerpts: [
        'Текст с <mark>совпадением</mark> и &lt;script&gt;',
        'Текст с <mark>совпадением</mark> и &lt;script&gt;'
      ],
      targets: ['#details', '#details'],
      anchored: true
    },
    {
      name: 'multiple anchors',
      excerpts: [
        'Текст с <mark>совпадением</mark> и &lt;script&gt;',
        'Текст с <mark>совпадением</mark> и &lt;script&gt;'
      ],
      targets: ['#details', '#other'],
      anchored: false
    },
    {
      name: 'canonical and anchor',
      excerpts: [
        'Текст с <mark>совпадением</mark> и &lt;script&gt;',
        'Текст с <mark>совпадением</mark> и &lt;script&gt;'
      ],
      targets: ['', '#details'],
      anchored: false
    },
    {
      name: 'canonical match',
      excerpts: ['Текст с <mark>совпадением</mark> и &lt;script&gt;'],
      targets: [''],
      anchored: false
    },
    {
      name: 'missing sub-result excerpt',
      excerpts: [undefined],
      targets: ['#details'],
      anchored: false
    },
    {
      name: 'empty sub-result excerpt',
      excerpts: [' \n '],
      targets: ['#details'],
      anchored: false
    },
    {
      name: 'empty anchor',
      excerpts: ['Текст с <mark>совпадением</mark> и &lt;script&gt;'],
      targets: ['#'],
      anchored: false
    },
    { name: 'no sub-results', excerpts: [], targets: [], anchored: false }
  ])('preserves the primary excerpt with $name', async ({ excerpts, targets, anchored }) => {
    const primaryExcerpt = 'Текст с <mark>совпадением</mark> и &lt;script&gt;';
    const url = '/news/long-page/?h=совпадение';
    const result: SearchResult = {
      url,
      title: 'Основная страница',
      section: { id: 'news', label: 'Новости' },
      excerptHtml: primaryExcerpt,
      excerptCutStart: true,
      excerptCutEnd: true,
      subResults: excerpts.map((excerptHtml, index) => ({
        url: `${url}${targets[index]}`,
        title: 'Контекст секции',
        excerptHtml
      }))
    };
    const client: SearchClient = { search: async (query) => readyResponse(query, [result]) };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'совпадение');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
    const link = view.getByRole('link');
    expect(link.getAttribute('href')).toBe(`${url}${anchored ? '#details' : ''}`);
    expect(link.querySelector('.result-context')?.textContent).toBe(
      anchored ? 'Контекст секции' : undefined
    );
    expect(link.querySelector('.site-search-result-excerpt')?.textContent).toBe(
      '… Текст с совпадением и <script> …'
    );
    expect(link.querySelector('mark')?.textContent).toBe('совпадением');
    expect(link.querySelector('script')).toBeNull();
  });

  it.each([
    {
      name: 'heading tail',
      title: 'Еще один срок вместо результата',
      excerptHtml: 'один <mark>срок</mark> вместо результата.',
      text: 'один срок вместо результата.',
      context: true
    },
    {
      name: 'paragraph tail',
      title: 'Оригиналы бланков',
      excerptHtml: 'вы получили от <mark>юриста.</mark>',
      text: 'вы получили от юриста.',
      context: true
    },
    {
      name: 'list item tail',
      title: 'Что сообщила ОК',
      excerptHtml: 'строительным работам. Дороги в <mark>Форесте:</mark>',
      text: 'строительным работам. Дороги в Форесте:',
      context: true
    },
    {
      name: 'complete marked heading and entities',
      title: 'Что сообщила ОК',
      excerptHtml: 'Что сообщила <mark>ОК.</mark> &lt;script&gt; &amp; текст…',
      text: 'Что сообщила ОК. <script> & текст…',
      context: false
    },
    {
      name: 'whitespace between adjacent marks',
      title: 'Ограждение площадки',
      excerptHtml: '<mark>площадке.</mark> <mark>Ограждение</mark>',
      text: 'площадке. Ограждение',
      context: true
    },
    {
      name: 'nonbreaking space entity between adjacent marks',
      title: 'Ограждение площадки',
      excerptHtml: '<mark>площадке.</mark>&nbsp;<mark>Ограждение</mark>',
      text: 'площадке.\u00a0Ограждение',
      context: true
    },
    {
      name: 'literal markup in context and excerpt',
      title: '<script>alert(1)</script>',
      excerptHtml: '&lt;img src=x onerror=alert(1)&gt; <mark>текст</mark>',
      text: '<img src=x onerror=alert(1)> текст',
      context: true
    }
  ])(
    'separates heading context without rewriting the $name',
    async ({ title, excerptHtml, text, context }) => {
      const url = '/news/fragment/?h=текст#details';
      const result: SearchResult = {
        url: '/news/fragment/?h=текст',
        title: 'Основная страница',
        section: { id: 'news', label: 'Новости' },
        excerptHtml,
        subResults: [{ url, title, excerptHtml }]
      };
      const client: SearchClient = { search: async (query) => readyResponse(query, [result]) };
      const opener = addOpener('Поиск');
      const view = render(SearchDialog, { props: { client } });
      await requestOpen(opener);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'текст');
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
      const link = view.getByRole('link');
      const excerpt = link.querySelector('.site-search-result-excerpt');
      const heading = link.querySelector('.result-context');

      expect({ context: heading?.textContent, excerpt: excerpt?.textContent }).toEqual({
        context: context ? title : undefined,
        excerpt: text
      });
      expect(heading?.nextElementSibling).toBe(context ? excerpt : undefined);
      expect(link.querySelectorAll('script, img')).toHaveLength(0);
      expect(link.getAttribute('href')).toBe(url);
    }
  );

  it('preserves highlights while separating context', async () => {
    const excerptHtml = '<mark>площадке.</mark>&nbsp;<mark>Ограждение</mark> &amp; текст';
    const result: SearchResult = {
      url: '/news/fragment/',
      title: 'Основная страница',
      section: { id: 'news', label: 'Новости' },
      excerptHtml,
      subResults: [{ url: '/news/fragment/#details', title: 'Контекст секции', excerptHtml }]
    };
    const client: SearchClient = { search: async (query) => readyResponse(query, [result]) };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    await requestOpen(opener);
    await enterDebouncedQuery(view.getByRole('searchbox'), 'ограждение');
    await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
    const link = view.getByRole('link');

    expect(
      [...(link.querySelector('.site-search-result-excerpt')?.childNodes ?? [])]
        .map((node) => ({
          kind: node instanceof HTMLElement ? node.tagName.toLowerCase() : 'text',
          text: node.textContent?.replaceAll('\u00a0', '·')
        }))
        .filter((node) => node.text)
    ).toMatchInlineSnapshot(`
      [
        {
          "kind": "mark",
          "text": "площадке.",
        },
        {
          "kind": "text",
          "text": "·",
        },
        {
          "kind": "mark",
          "text": "Ограждение",
        },
        {
          "kind": "text",
          "text": " & текст",
        },
      ]
    `);
  });

  it.each([undefined, '', ' \n '])(
    'does not replace an absent primary excerpt (%j)',
    async (excerptHtml) => {
      const result: SearchResult = {
        url: '/news/long-page/',
        title: 'Основная страница',
        section: { id: 'news', label: 'Новости' },
        description: 'Описание страницы',
        excerptHtml,
        subResults: [
          {
            url: '/news/long-page/#details',
            title: 'Чужая секция',
            excerptHtml: 'Чужой <mark>фрагмент</mark>'
          }
        ]
      };
      const client: SearchClient = { search: async (query) => readyResponse(query, [result]) };
      const opener = addOpener('Поиск');
      const view = render(SearchDialog, { props: { client } });
      await requestOpen(opener);
      await enterDebouncedQuery(view.getByRole('searchbox'), 'совпадение');
      await waitFor(() => expect(view.getAllByRole('link')).toHaveLength(1));
      const link = view.getByRole('link');
      expect(link.getAttribute('href')).toBe(result.url);
      expect(link.textContent).not.toContain('Чужой фрагмент');
      expect(link.textContent).toContain('Описание страницы');
    }
  );

  it('handles empty, unavailable, current errors, and stale thrown errors', async () => {
    const staleRequest = deferred<SearchResponse | undefined>();
    const search = vi.fn((query: string): Promise<SearchResponse | undefined> => {
      switch (query) {
        case 'пусто':
          return Promise.resolve(readyResponse(query, []));
        case 'разработка':
          return Promise.resolve({ state: 'devUnavailable', query });
        case 'ошибка':
          return Promise.reject(new Error('Pagefind failed'));
        case 'старый':
          return staleRequest.promise;
        case 'новый':
          return Promise.resolve(readyResponse(query, [resultAt(20)]));
        default:
          return Promise.resolve(readyResponse(query, []));
      }
    });
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });
    const dialog = dialogFrom(view.container);

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });

    await enterDebouncedQuery(input, 'пусто');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('empty'));

    await enterDebouncedQuery(input, 'разработка');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('dev-unavailable'));
    expect(view.getByRole('region', { name: 'Результаты поиска' }).getAttribute('aria-busy')).toBe(
      'false'
    );

    await enterDebouncedQuery(input, 'ошибка');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('error'));
    const errorRegion = view.getByRole('region', { name: 'Результаты поиска' });
    expect(errorRegion.textContent).toContain('обновить страницу');
    expect(dialog.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
      errorRegion.textContent?.trim()
    );
    expect(
      [...dialog.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))
    ).toMatchInlineSnapshot(`
      [
        "Закрыть",
      ]
    `);
    await fireEvent.click(view.getByRole('button', { name: 'Закрыть' }));
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
    await requestOpen(opener);

    await enterDebouncedQuery(input, 'старый');
    await enterDebouncedQuery(input, 'новый');
    await waitFor(() => expect(dialog.dataset.searchState).toBe('results'));
    expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-20/');

    staleRequest.reject(new Error('Old Pagefind failure'));
    await waitFor(() => expect(dialog.dataset.searchState).toBe('results'));
    expect(view.getByRole('link').getAttribute('href')).toBe('/news/result-20/');
  });

  it('cleans up a pending search without focusing the opener on unmount', async () => {
    const search = vi.fn(async (query: string) => readyResponse(query, []));
    const client: SearchClient = { search };
    const opener = addOpener('Поиск');
    const view = render(SearchDialog, { props: { client } });

    await requestOpen(opener);
    const input = view.getByRole('searchbox', { name: 'Что найти на сайте' });
    await waitFor(() => expect(document.activeElement).toBe(input));

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await fireEvent.input(input, { target: { value: 'до перехода' } });
    view.unmount();
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    vi.useRealTimers();

    expect(search).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(opener);
  });
});
