import { describe, expect, it, vi } from 'vitest';

import { createPagefindSearchClient } from '../client';
import type { PagefindRuntime, PagefindSearchResponse } from '../client.internal.types';
import { SEARCH_QUERY_MAX_LENGTH, SEARCH_RESULT_DEFAULT_LIMIT } from '../client.types';
import { SearchResultLoadError } from '../result-load-error';

const responseWith = (...data: readonly unknown[]): PagefindSearchResponse => ({
  results: data.map((value, index) => ({
    id: `result-${index + 1}`,
    data: async () => value
  }))
});

const trackedResponseWith = (...values: readonly unknown[]) => {
  const data = values.map((value) => vi.fn(async () => value));
  const response: PagefindSearchResponse = {
    results: data.map((load, index) => ({
      id: `result-${index + 1}`,
      data: load
    }))
  };

  return { data, response };
};

const validResult = (index: number) => ({
  url: `/news/result-${index}/`,
  excerpt: `Результат ${index}`,
  meta: {
    title: `Результат ${index}`,
    sectionId: 'news',
    sectionLabel: 'Новости'
  }
});

const parcel = (code: string, part: string, aliases = '') => ({
  url: `/map/?p=${code}&h=`,
  raw_url: `/map/?p=${code}`,
  meta: { title: code, part, aliases, sectionId: 'parcels' }
});

const dataCallCount = (loaders: ReturnType<typeof trackedResponseWith>['data']): number =>
  loaders.reduce((total, loader) => total + loader.mock.calls.length, 0);

const runtimeWith = (response: PagefindSearchResponse) => {
  const init = vi.fn(async () => {});
  const options = vi.fn(async () => {});
  const preload = vi.fn(async () => {});
  const search = vi.fn<PagefindRuntime['search']>(async () => response);
  const runtime: PagefindRuntime = { init, options, preload, search };

  return { init, options, preload, runtime, search };
};

describe('Pagefind search client', () => {
  it('uses the catalog summary without repeating the heading in the excerpt', async () => {
    const description = '5 свободных участков по 4 млн ₽';
    const { runtime } = runtimeWith(
      responseWith({
        url: '/buy/river/',
        meta: { title: 'Шелково Ривер', sectionId: 'buy', sectionLabel: 'Участки', description },
        excerpt: `Шелково <mark>Ривер</mark>. Цены: ${description}`
      })
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    await expect(client.search('Ривер')).resolves.toMatchObject({
      results: [{ description, excerptHtml: undefined }]
    });
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true]
  ])(
    'separates raw excerpt cuts (%j, %j) from primary and section text',
    async (cutStart, cutEnd) => {
      const marker = '<!--pagefind-excerpt-cut-->';
      const html = '<mark>Текст</mark> <mark>рядом</mark> &lt;script&gt; &amp;';
      const { runtime } = runtimeWith(
        responseWith({
          ...validResult(1),
          excerpt: `${cutStart ? marker : ''} ${html} ${cutEnd ? marker : ''}`,
          sub_results: [
            {
              url: '/news/result-1/#section',
              title: 'Секция',
              excerpt: `${marker}${html}${marker}`
            }
          ]
        })
      );
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => runtime
      });
      const response = await client.search('два слова');
      expect(response?.state === 'ready' ? response.results[0] : undefined).toMatchObject({
        excerptHtml: html,
        excerptCutStart: cutStart,
        excerptCutEnd: cutEnd,
        subResults: [{ excerptHtml: html }]
      });
    }
  );

  it.each([
    '…<mark>Текст</mark>...',
    '...<mark>Текст</mark>…',
    '&lt;!--pagefind-excerpt-cut--&gt;<mark>Текст</mark>&lt;!--pagefind-excerpt-cut--&gt;',
    'Текст <!--pagefind-excerpt-cut--> внутри',
    '<!--PAGEFIND-EXCERPT-CUT-->Текст'
  ])('preserves authored punctuation and non-edge or escaped markers in %j', async (html) => {
    const marker = '<!--pagefind-excerpt-cut-->';
    const { runtime } = runtimeWith(
      responseWith({ ...validResult(1), excerpt: `${marker}${html}${marker}` })
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const response = await client.search('два слова');
    expect(response?.state === 'ready' ? response.results[0]?.excerptHtml : undefined).toBe(html);
  });

  it('loads, configures, and initializes one runtime lazily without applying sort', async () => {
    const { init, options, runtime, search } = runtimeWith(responseWith());
    const loadPagefind = vi.fn(async () => runtime);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind
    });

    expect(loadPagefind).not.toHaveBeenCalled();
    await expect(client.search('   ')).resolves.toMatchInlineSnapshot(`
      {
        "query": "",
        "results": [],
        "searchQuery": "",
        "state": "ready",
        "total": 0,
      }
    `);
    expect(loadPagefind).not.toHaveBeenCalled();
    await client.init?.();
    await client.init?.();
    await client.search('первый');
    await client.search('второй');

    expect(loadPagefind).toHaveBeenCalledOnce();
    expect(init).toHaveBeenCalledOnce();
    expect(options.mock.calls).toMatchInlineSnapshot(`
      [
        [
          {
            "excerptEllipsis": "<!--pagefind-excerpt-cut-->",
            "highlightParam": "h",
            "ranking": {
              "metaWeights": {
                "aliases": 3,
                "publishedAt": 0,
                "sectionId": 0,
                "sectionLabel": 0,
                "tags": 1.75,
              },
            },
          },
        ],
      ]
    `);
    expect(search.mock.calls).toMatchInlineSnapshot(`
      [
        [
          "первый",
        ],
        [
          ""первый"",
        ],
        [
          "второй",
        ],
        [
          ""второй"",
        ],
      ]
    `);
  });

  it('retries runtime loading and configuration after failures', async () => {
    const { options, runtime } = runtimeWith(responseWith());
    options.mockRejectedValueOnce(new Error('options failed')).mockResolvedValue(undefined);
    const loadPagefind = vi
      .fn<() => Promise<PagefindRuntime>>()
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValue(runtime);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind
    });

    await expect(client.search('первый')).rejects.toThrow('load failed');
    await expect(client.search('второй')).rejects.toThrow('options failed');
    await expect(client.search('третий')).resolves.toMatchObject({
      state: 'ready',
      query: 'третий'
    });
    expect(loadPagefind).toHaveBeenCalledTimes(3);
    expect(options).toHaveBeenCalledTimes(2);
  });

  it('reuses result IDs and only loads additions for a larger batch', async () => {
    const tracked = trackedResponseWith(
      ...Array.from({ length: 16 }, (_, index) => validResult(index + 1))
    );
    const { runtime, search } = runtimeWith(tracked.response);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const initial = await client.search('  тарифы  ');

    expect(initial).toMatchObject({
      state: 'ready',
      total: 16,
      results: { length: SEARCH_RESULT_DEFAULT_LIMIT }
    });
    expect(dataCallCount(tracked.data)).toBe(SEARCH_RESULT_DEFAULT_LIMIT);
    expect(
      tracked.data.slice(SEARCH_RESULT_DEFAULT_LIMIT).every((load) => load.mock.calls.length === 0)
    ).toBe(true);

    const repeated = await client.search('тарифы');

    expect(repeated).toMatchObject({
      state: 'ready',
      total: 16,
      results: { length: SEARCH_RESULT_DEFAULT_LIMIT }
    });
    expect(dataCallCount(tracked.data)).toBe(SEARCH_RESULT_DEFAULT_LIMIT);

    const expanded = await client.search('тарифы', 16);

    expect(expanded).toMatchObject({
      state: 'ready',
      total: 16,
      results: { length: 16 }
    });
    expect(search).toHaveBeenCalledTimes(4);
    expect(dataCallCount(tracked.data)).toBe(16);
    expect(tracked.data.every((load) => load.mock.calls.length === 1)).toBe(true);
  });

  it('does not load Pagefind when the dev snapshot is unavailable', async () => {
    const { runtime } = runtimeWith(responseWith());
    const loadPagefind = vi.fn(async () => runtime);
    const client = createPagefindSearchClient({
      available: false,
      loadPagefind
    });

    await expect(client.search('  тариф  ')).resolves.toMatchInlineSnapshot(`
      {
        "query": "тариф",
        "state": "devUnavailable",
      }
    `);
    await client.init?.();
    await client.preload?.('тариф');
    await expect(client.searchParcelSuggestions('V1', 8)).rejects.toThrow();
    expect(loadPagefind).not.toHaveBeenCalled();
  });

  it('retains only the latest exact query through a series of successful searches', async () => {
    const { runtime, search } = runtimeWith(responseWith(validResult(1)));
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const queries = Array.from({ length: 32 }, (_, index) => `запрос${index}`);

    for (const query of queries) {
      await client.search(query);
    }
    await client.search('запрос31', 16);
    expect(search.mock.calls.filter(([query]) => query === '"запрос31"')).toHaveLength(1);

    for (const query of queries.slice(0, -1)) {
      await client.search(query);
      expect(search.mock.calls.filter(([value]) => value === `"${query}"`)).toHaveLength(2);
    }
  });

  it.each(['другой', 'два слова', '', 'м'])(
    'drops the previous exact response when the effective query changes to %j',
    async (nextQuery) => {
      const { runtime, search } = runtimeWith(responseWith(validResult(1)));
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => runtime
      });

      await client.search('еда');
      await client.search(nextQuery);
      await client.search('еда');

      expect(search.mock.calls.filter(([query]) => query === '"еда"')).toHaveLength(2);
    }
  );

  it('shares an in-flight exact response with a larger request for the same query', async () => {
    const pending = Promise.withResolvers<PagefindSearchResponse>();
    const tracked = trackedResponseWith(validResult(1), validResult(2));
    const { runtime, search } = runtimeWith(tracked.response);
    search
      .mockImplementationOnce(async () => tracked.response)
      .mockImplementationOnce(() => pending.promise);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const initial = client.search('еда', 1);
    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const expanded = client.search('  еда  ', 2);
    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(3));
    pending.resolve(tracked.response);

    await expect(initial).resolves.toBeUndefined();
    await expect(expanded).resolves.toMatchObject({ state: 'ready', results: { length: 2 } });
    expect(dataCallCount(tracked.data)).toBe(2);
  });

  it('retries a rejected exact search without reinitializing the runtime', async () => {
    const { runtime, search, init } = runtimeWith(responseWith(validResult(1)));
    search.mockResolvedValueOnce(responseWith()).mockRejectedValueOnce(new Error('exact failed'));
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    await expect(client.search('еда')).rejects.toThrow('exact failed');
    await expect(client.search('еда')).resolves.toMatchObject({ state: 'ready', total: 1 });
    expect(search.mock.calls.filter(([query]) => query === '"еда"')).toHaveLength(2);
    expect(init).toHaveBeenCalledOnce();
  });

  it.each(['resolve', 'reject'] as const)(
    'does not let an old exact %s overwrite or evict a new response for the same token',
    async (settlement) => {
      const pending = Promise.withResolvers<PagefindSearchResponse>();
      const response = responseWith(validResult(1));
      const { runtime, search } = runtimeWith(response);
      search.mockResolvedValueOnce(response).mockImplementationOnce(() => pending.promise);
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => runtime
      });

      const older = client.search('еда');
      await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2));
      await client.search('вода');
      await expect(client.search('еда')).resolves.toMatchObject({ state: 'ready', total: 1 });
      if (settlement === 'resolve') {
        pending.resolve(responseWith());
        await expect(older).resolves.toBeUndefined();
      } else {
        pending.reject(new Error('stale exact failed'));
        await expect(older).rejects.toThrow('stale exact failed');
      }
      await client.search('еда', 16);

      expect(search.mock.calls.filter(([query]) => query === '"еда"')).toHaveLength(2);
    }
  );

  it('discards a pending exact response after clearing the query', async () => {
    const pending = Promise.withResolvers<PagefindSearchResponse>();
    const { runtime, search } = runtimeWith(responseWith(validResult(1)));
    search.mockResolvedValueOnce(responseWith()).mockImplementationOnce(() => pending.promise);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const older = client.search('еда');
    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    await client.search('');
    pending.resolve(responseWith(validResult(1)));
    await expect(older).resolves.toBeUndefined();
    await client.search('еда');

    expect(search.mock.calls.filter(([query]) => query === '"еда"')).toHaveLength(2);
  });

  it('preserves same-document sub-results in Pagefind order without internal scoring', async () => {
    const { runtime } = runtimeWith(
      responseWith(
        {
          url: 'https://kpshelkovo.online/news/item/index.html?source=test&h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5#old',
          excerpt: 'Текст с <mark>совпадением</mark> и &lt;script&gt;alert(1)&lt;/script&gt;',
          content: '<script>alert(1)</script>',
          meta: {
            title: '  Заголовок\n новости  ',
            description: '  Короткое   описание ',
            sectionId: ' news ',
            sectionLabel: ' Новости ',
            publishedAt: '2026-08-14',
            unchecked: '<img src=x onerror=alert(1)>'
          },
          sub_results: [
            {
              url: '/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5',
              title: 'Страница целиком',
              excerpt: '  Без\nякоря и &lt;script&gt;alert(1)&lt;/script&gt;'
            },
            {
              url: '/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5#overview',
              title: 'Обзор',
              excerpt: 'Общий фрагмент',
              weighted_locations: [{ balanced_score: 1 }]
            },
            {
              url: '/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5#details',
              title: '  Подробности  ',
              excerpt: 'Еще <mark>текст</mark>',
              weighted_locations: [{ balanced_score: 10 }]
            },
            {
              url: '/news/other/#details',
              title: 'Другой документ',
              excerpt: 'Не должен попасть в результат'
            },
            {
              url: 'https://example.com/news/item/#details',
              title: 'Внешний документ',
              excerpt: 'Не должен попасть в результат'
            },
            {
              url: '/news/other/',
              title: 'Другой документ без якоря',
              excerpt: 'Не должен попасть в результат'
            }
          ]
        },
        {
          url: '/815/compare/settlements/shelkovo/',
          meta: {
            title: 'Шелково',
            sectionId: 'compare',
            sectionLabel: 'Сравнение поселков'
          }
        }
      )
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    await expect(client.search('текст')).resolves.toMatchInlineSnapshot(`
      {
        "query": "текст",
        "results": [
          {
            "description": "Короткое описание",
            "excerptCutEnd": false,
            "excerptCutStart": false,
            "excerptHtml": "Текст с <mark>совпадением</mark> и &lt;script&gt;alert(1)&lt;/script&gt;",
            "matchContext": undefined,
            "publishedAt": "2026-08-14",
            "section": {
              "id": "news",
              "label": "Новости",
            },
            "subResults": [
              {
                "excerptHtml": "Без якоря и &lt;script&gt;alert(1)&lt;/script&gt;",
                "title": "Страница целиком",
                "url": "/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5",
              },
              {
                "excerptHtml": "Общий фрагмент",
                "title": "Обзор",
                "url": "/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5#overview",
              },
              {
                "excerptHtml": "Еще <mark>текст</mark>",
                "title": "Подробности",
                "url": "/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5#details",
              },
            ],
            "title": "Заголовок новости",
            "url": "/news/item/?h=%D1%82%D0%B5%D0%BA%D1%81%D1%82&h=%D1%81%D0%BE%D0%B2%D0%BF%D0%B0%D0%B4%D0%B5%D0%BD%D0%B8%D0%B5",
          },
          {
            "description": undefined,
            "excerptCutEnd": undefined,
            "excerptCutStart": undefined,
            "excerptHtml": undefined,
            "matchContext": undefined,
            "publishedAt": undefined,
            "section": {
              "id": "compare",
              "label": "Сравнение поселков",
            },
            "subResults": [],
            "title": "Шелково",
            "url": "/815/compare/settlements/shelkovo/",
          },
        ],
        "searchQuery": "текст",
        "state": "ready",
        "total": 2,
      }
    `);
  });

  it('uses a natural context when only news tags match', async () => {
    const response: PagefindSearchResponse = {
      results: [
        {
          id: 'tagged-news',
          matchedMetaFields: ['tags'],
          score: 4,
          words: [],
          data: async () => ({
            url: '/news/tagged/',
            excerpt: 'Случайное начало статьи, не связанное с запросом',
            meta: {
              title: 'Новость с тегами',
              description: 'Описание новости',
              sectionId: 'news',
              sectionLabel: 'Новости',
              tags: 'благоустройство, дороги'
            }
          })
        }
      ]
    };
    const { runtime } = runtimeWith(response);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    await expect(client.search('благоустройство')).resolves.toMatchObject({
      results: [
        {
          excerptHtml: undefined,
          matchContext: 'Темы новости: благоустройство, дороги.'
        }
      ]
    });
  });

  it('reranks news and meetings by age without penalizing long-running status events', async () => {
    const result = (
      id: string,
      score: number,
      title: string,
      sectionId: 'meetings' | 'news' | 'status',
      publishedAt: string
    ) => ({
      id,
      score,
      data: async () => ({
        url: `/${sectionId}/${id}/`,
        meta: {
          title,
          sectionId,
          sectionLabel: sectionId,
          publishedAt
        }
      })
    });
    const response: PagefindSearchResponse = {
      results: [
        result('old-exact-news', 12, 'Старая точная новость', 'news', '2025-08-15'),
        result('old-close-news', 11.4, 'Старая близкая новость', 'news', '2025-08-15'),
        result('fresh-news', 10, 'Свежая новость', 'news', '2026-08-01'),
        result('long-running-incident', 10, 'Длительный инцидент', 'status', '2025-08-15'),
        result('fresh-incident', 4, 'Свежий инцидент', 'status', '2026-08-01'),
        result('old-meeting', 10, 'Старая встреча', 'meetings', '2022-08-14'),
        result('fresh-meeting', 6, 'Свежая встреча', 'meetings', '2026-02-21')
      ]
    };
    const { runtime } = runtimeWith(response);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime,
      now: () => new Date('2026-08-15T12:00:00Z')
    });
    const search = await client.search('общий запрос');

    expect(search?.state === 'ready' ? search.results.map(({ title }) => title) : [])
      .toMatchInlineSnapshot(`
      [
        "Старая точная новость",
        "Свежая новость",
        "Старая близкая новость",
        "Длительный инцидент",
        "Свежая встреча",
        "Старая встреча",
        "Свежий инцидент",
      ]
    `);
  });

  it('normalizes result limits without imposing a product cap', async () => {
    const tracked = trackedResponseWith(
      ...Array.from({ length: 12 }, (_, index) => validResult(index + 1))
    );
    const { runtime } = runtimeWith(tracked.response);
    const searchWithLimit = async (limit: number) => {
      tracked.data.forEach((load) => load.mockClear());
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => runtime
      });

      return client.search('limit', limit);
    };

    await searchWithLimit(Number.NaN);
    expect(dataCallCount(tracked.data)).toBe(SEARCH_RESULT_DEFAULT_LIMIT);

    await searchWithLimit(0);
    expect(dataCallCount(tracked.data)).toBe(1);

    await searchWithLimit(3.9);
    expect(dataCallCount(tracked.data)).toBe(3);

    const allAvailable = await searchWithLimit(1_000);
    expect(dataCallCount(tracked.data)).toBe(12);
    expect(allAvailable).toMatchObject({
      state: 'ready',
      total: 12,
      results: { length: 12 }
    });
  });

  it('uses separate cached data for the same ID under different queries', async () => {
    const firstData = vi.fn(async () => ({
      ...validResult(1),
      excerpt: 'Совпадение <mark>первого</mark> запроса'
    }));
    const secondData = vi.fn(async () => ({
      ...validResult(1),
      excerpt: 'Совпадение <mark>второго</mark> запроса'
    }));
    const search = vi.fn<PagefindRuntime['search']>(async (query) => ({
      results: [
        {
          id: 'shared-result',
          data: query?.includes('первый') ? firstData : secondData
        }
      ]
    }));
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const first = await client.search('первый', 1);
    const second = await client.search('второй', 1);

    expect([first, second]).toMatchObject([
      {
        results: [{ excerptHtml: 'Совпадение <mark>первого</mark> запроса' }]
      },
      {
        results: [{ excerptHtml: 'Совпадение <mark>второго</mark> запроса' }]
      }
    ]);
    expect(firstData).toHaveBeenCalledOnce();
    expect(secondData).toHaveBeenCalledOnce();
  });

  it('evicts rejected result data so the same query can retry', async () => {
    const cause = new Error('fragment failed');
    const data = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(cause)
      .mockResolvedValue(validResult(1));
    const response: PagefindSearchResponse = {
      results: [{ id: 'retry-result', data }]
    };
    const { runtime } = runtimeWith(response);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    await expect(client.search('ошибка', 1)).rejects.toMatchObject({
      name: 'SearchResultLoadError',
      cause
    });
    await expect(client.search('ошибка', 1)).resolves.toMatchObject({
      state: 'ready',
      results: { length: 1 }
    });
    expect(data).toHaveBeenCalledTimes(2);
  });

  it('retains successful result data while retrying a failed expansion at the same limit', async () => {
    const successful = vi.fn(async () => validResult(1));
    const cause = new Error('fragment failed');
    const failing = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(cause)
      .mockResolvedValue(validResult(2));
    const { runtime, init } = runtimeWith({
      results: [
        { id: 'first', data: successful },
        { id: 'second', data: failing }
      ]
    });
    const loadPagefind = vi.fn(async () => runtime);
    const client = createPagefindSearchClient({ available: true, loadPagefind });
    await client.search('два слова', 1);
    await expect(client.search('два слова', 2)).rejects.toMatchObject({
      name: 'SearchResultLoadError',
      cause
    });
    const response = await client.search('два слова', 2);
    expect({
      urls: response?.state === 'ready' ? response.results.map((result) => result.url) : [],
      dataCalls: [successful.mock.calls.length, failing.mock.calls.length],
      initCalls: init.mock.calls.length,
      loadCalls: loadPagefind.mock.calls.length
    }).toMatchInlineSnapshot(`
      {
        "dataCalls": [
          1,
          2,
        ],
        "initCalls": 1,
        "loadCalls": 1,
        "urls": [
          "/news/result-1/",
          "/news/result-2/",
        ],
      }
    `);
  });

  it.each([false, true])(
    'marks only the data read and retries it (inverse-prefix: %j)',
    async (inverse) => {
      const cause = new Error('fragment failed');
      const data = vi
        .fn<() => Promise<unknown>>()
        .mockRejectedValueOnce(cause)
        .mockResolvedValue({
          ...validResult(1),
          content: 'Калькулятор',
          locations: [0]
        });
      const response = { results: [{ id: 'first', data }] };
      const { runtime, search } = runtimeWith(response);
      if (inverse) {
        search.mockImplementation(async (query) =>
          query.startsWith('"') ? responseWith() : response
        );
      }
      const client = createPagefindSearchClient({
        available: true,
        loadPagefind: async () => runtime
      });
      const query = inverse ? 'калькуля' : 'два слова';
      const failure = await client.search(query).catch((error: unknown) => error);
      expect(failure instanceof SearchResultLoadError ? failure.cause : undefined).toBe(cause);
      await expect(client.search(query)).resolves.toMatchObject({ results: { length: 1 } });
      expect(data).toHaveBeenCalledTimes(2);
    }
  );

  it.each([
    'import',
    'options',
    'init',
    'broad',
    'exact',
    'normalization',
    'inverse normalization'
  ] as const)('does not mark a failure in %s as a retryable result read', async (stage) => {
    const cause = new Error(stage);
    const value = {
      ...validResult(1),
      get content() {
        if (stage === 'inverse normalization') {
          throw cause;
        }
        return 'Текст';
      },
      get meta() {
        if (stage === 'normalization') {
          throw cause;
        }
        return validResult(1).meta;
      }
    };
    const { runtime, options, init, search } = runtimeWith(responseWith(value));
    const loadPagefind = vi.fn(async () => runtime);
    if (stage === 'import') {
      loadPagefind.mockRejectedValue(cause);
    }
    if (stage === 'options') {
      options.mockRejectedValue(cause);
    }
    if (stage === 'init') {
      init.mockRejectedValue(cause);
    }
    if (stage === 'broad') {
      search.mockRejectedValue(cause);
    }
    if (stage === 'exact') {
      search.mockImplementation(async (query) => {
        if (query.startsWith('"')) {
          throw cause;
        }
        return responseWith(value);
      });
    }
    if (stage === 'inverse normalization') {
      search.mockImplementation(async (query) =>
        query.startsWith('"') ? responseWith() : responseWith(value)
      );
    }
    const client = createPagefindSearchClient({ available: true, loadPagefind });
    await expect(client.search('калькуля')).rejects.toBe(cause);
  });

  it('evicts a stale rejection only from its captured query cache', async () => {
    let rejectOlder: (reason: Error) => void = () => {};
    const olderDataPromise = new Promise<unknown>((_resolve, reject) => {
      rejectOlder = reject;
    });
    const olderData = vi.fn(() => olderDataPromise);
    const newerData = vi.fn(async () => validResult(2));
    const search = vi.fn<PagefindRuntime['search']>(async (query) => ({
      results: [
        {
          id: 'shared-result',
          data: query?.includes('старый') ? olderData : newerData
        }
      ]
    }));
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const olderRequest = client.search('старый', 1);
    await vi.waitFor(() => expect(olderData).toHaveBeenCalledOnce());
    await client.search('новый', 1);
    const cause = new Error('stale fragment failed');
    rejectOlder(cause);

    await expect(olderRequest).rejects.toMatchObject({ name: 'SearchResultLoadError', cause });
    await client.search('новый', 1);
    expect(newerData).toHaveBeenCalledOnce();
  });

  it('keeps changed IDs separate and does not persist invalid IDs', async () => {
    const firstData = vi.fn(async () => validResult(1));
    const secondData = vi.fn(async () => validResult(2));
    const invalidData = vi.fn(async () => validResult(3));
    const search = vi.fn<PagefindRuntime['search']>(async (query) => {
      if (query?.includes('первый')) {
        return { results: [{ id: 'first-result', data: firstData }] };
      }
      if (query?.includes('второй')) {
        return { results: [{ id: 'second-result', data: secondData }] };
      }

      return { results: [{ id: '  ', data: invalidData }] };
    });
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const first = await client.search('первый', 1);
    const second = await client.search('второй', 1);
    await client.search('без id', 1);
    await client.search('снова без id', 1);

    expect([first, second]).toMatchObject([
      { state: 'ready', results: [{ title: 'Результат 1' }] },
      { state: 'ready', results: [{ title: 'Результат 2' }] }
    ]);
    expect(firstData).toHaveBeenCalledOnce();
    expect(secondData).toHaveBeenCalledOnce();
    expect(invalidData).toHaveBeenCalledTimes(2);
  });

  it('normalizes whitespace and limits the query before preloading and searching', async () => {
    const { preload, runtime, search } = runtimeWith(responseWith());
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const limitedQuery = `  ${'я'.repeat(SEARCH_QUERY_MAX_LENGTH + 10)}  `;

    await client.preload?.('   ');
    await client.preload?.(limitedQuery);
    const result = await client.search(limitedQuery);

    expect(preload).toHaveBeenCalledOnce();
    expect(preload).toHaveBeenCalledWith('я'.repeat(SEARCH_QUERY_MAX_LENGTH));
    expect(search).toHaveBeenCalledWith('я'.repeat(SEARCH_QUERY_MAX_LENGTH));
    expect(result?.query).toHaveLength(SEARCH_QUERY_MAX_LENGTH);
  });

  it('keeps the visible query but removes every one-character token from Pagefind', async () => {
    const { preload, runtime, search } = runtimeWith(responseWith());
    const loadPagefind = vi.fn(async () => runtime);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind
    });

    await client.preload?.('  подать в суд и тариф м  ');
    const result = await client.search('  подать в суд и тариф м  ');
    const ignoredLetter = await client.search(' м ');
    const ignoredNumber = await client.search(' 1 ');

    expect({
      ignoredLetter,
      ignoredNumber,
      loadCalls: loadPagefind.mock.calls.length,
      preloadCalls: preload.mock.calls,
      result,
      searchCalls: search.mock.calls
    }).toMatchInlineSnapshot(`
      {
        "ignoredLetter": {
          "query": "м",
          "results": [],
          "searchQuery": "",
          "state": "ready",
          "total": 0,
        },
        "ignoredNumber": {
          "query": "1",
          "results": [],
          "searchQuery": "",
          "state": "ready",
          "total": 0,
        },
        "loadCalls": 1,
        "preloadCalls": [
          [
            "подать суд тариф",
          ],
        ],
        "result": {
          "query": "подать в суд и тариф м",
          "results": [],
          "searchQuery": "подать суд тариф",
          "state": "ready",
          "total": 0,
        },
        "searchCalls": [
          [
            "подать суд тариф",
          ],
        ],
      }
    `);
  });

  it('rejects Pagefind inverse-prefix fallback for a missing long token', async () => {
    const broadResponse = responseWith(validResult(1));
    const search = vi.fn<PagefindRuntime['search']>(async (query) =>
      query === '"медицина"' ? responseWith() : broadResponse
    );
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    expect({
      result: await client.search('медицина'),
      searchCalls: search.mock.calls
    }).toMatchInlineSnapshot(`
      {
        "result": {
          "query": "медицина",
          "results": [],
          "searchQuery": "медицина",
          "state": "ready",
          "total": 0,
        },
        "searchCalls": [
          [
            "медицина",
          ],
          [
            ""медицина"",
          ],
        ],
      }
    `);
  });

  it('keeps Pagefind forward-prefix results for a missing long token', async () => {
    const firstData = vi.fn(async () => ({
      ...validResult(1),
      content: 'Калькулятор тарифа',
      locations: [0]
    }));
    const secondData = vi.fn(async () => ({
      ...validResult(2),
      content: 'Возьмите калькулятор',
      locations: [1]
    }));
    const broadResponse: PagefindSearchResponse = {
      results: [
        { id: 'calculator', score: 10, words: [0], data: firstData },
        { id: 'meeting', score: 1, words: [1], data: secondData }
      ]
    };
    const search = vi.fn<PagefindRuntime['search']>(async (query) =>
      query === '"калькуля"' ? responseWith() : broadResponse
    );
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const result = await client.search('калькуля');

    expect({
      dataCalls: [firstData.mock.calls.length, secondData.mock.calls.length],
      result,
      searchCalls: search.mock.calls
    }).toMatchInlineSnapshot(`
      {
        "dataCalls": [
          1,
          1,
        ],
        "result": {
          "query": "калькуля",
          "results": [
            {
              "description": undefined,
              "excerptCutEnd": false,
              "excerptCutStart": false,
              "excerptHtml": "Результат 1",
              "matchContext": undefined,
              "publishedAt": undefined,
              "section": {
                "id": "news",
                "label": "Новости",
              },
              "subResults": [],
              "title": "Результат 1",
              "url": "/news/result-1/",
            },
            {
              "description": undefined,
              "excerptCutEnd": false,
              "excerptCutStart": false,
              "excerptHtml": "Результат 2",
              "matchContext": undefined,
              "publishedAt": undefined,
              "section": {
                "id": "news",
                "label": "Новости",
              },
              "subResults": [],
              "title": "Результат 2",
              "url": "/news/result-2/",
            },
          ],
          "searchQuery": "калькуля",
          "state": "ready",
          "total": 2,
        },
        "searchCalls": [
          [
            "калькуля",
          ],
          [
            ""калькуля"",
          ],
        ],
      }
    `);
  });

  it('uses exact short-word matches without losing Pagefind ranking data', async () => {
    const data = {
      broadFood: vi.fn(async () => ({
        ...validResult(1),
        excerpt: 'Широкое совпадение 1'
      })),
      broadMeeting: vi.fn(async () => ({
        ...validResult(3),
        excerpt: 'Широкое совпадение 3'
      })),
      broadNoise: vi.fn(async () => validResult(2)),
      exactFood: vi.fn(async () => ({
        ...validResult(1),
        excerpt: 'Точное совпадение 1'
      })),
      exactMeeting: vi.fn(async () => ({
        ...validResult(3),
        excerpt: 'Точное совпадение 3'
      }))
    };
    const broadResponse: PagefindSearchResponse = {
      results: [
        { id: 'food', score: 12, data: data.broadFood },
        { id: 'noise', score: 8, data: data.broadNoise },
        { id: 'meeting', score: 1, data: data.broadMeeting }
      ]
    };
    const exactResponse: PagefindSearchResponse = {
      results: [
        { id: 'food', data: data.exactFood },
        { id: 'meeting', data: data.exactMeeting }
      ]
    };
    const search = vi.fn<PagefindRuntime['search']>(async (query) =>
      query === '"еда"' ? exactResponse : broadResponse
    );
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const result = await client.search('еда');

    expect({
      dataCalls: {
        broadFood: data.broadFood.mock.calls.length,
        broadMeeting: data.broadMeeting.mock.calls.length,
        broadNoise: data.broadNoise.mock.calls.length,
        exactFood: data.exactFood.mock.calls.length,
        exactMeeting: data.exactMeeting.mock.calls.length
      },
      result,
      searchCalls: search.mock.calls
    }).toMatchInlineSnapshot(`
      {
        "dataCalls": {
          "broadFood": 0,
          "broadMeeting": 0,
          "broadNoise": 0,
          "exactFood": 1,
          "exactMeeting": 1,
        },
        "result": {
          "query": "еда",
          "results": [
            {
              "description": undefined,
              "excerptCutEnd": false,
              "excerptCutStart": false,
              "excerptHtml": "Точное совпадение 1",
              "matchContext": undefined,
              "publishedAt": undefined,
              "section": {
                "id": "news",
                "label": "Новости",
              },
              "subResults": [],
              "title": "Результат 1",
              "url": "/news/result-1/",
            },
            {
              "description": undefined,
              "excerptCutEnd": false,
              "excerptCutStart": false,
              "excerptHtml": "Точное совпадение 3",
              "matchContext": undefined,
              "publishedAt": undefined,
              "section": {
                "id": "news",
                "label": "Новости",
              },
              "subResults": [],
              "title": "Результат 3",
              "url": "/news/result-3/",
            },
          ],
          "searchQuery": "еда",
          "state": "ready",
          "total": 2,
        },
        "searchCalls": [
          [
            "еда",
          ],
          [
            ""еда"",
          ],
        ],
      }
    `);
  });

  it('keeps prefix search for an unfinished short word without exact matches', async () => {
    const broadResponse = responseWith(validResult(1));
    const search = vi.fn<PagefindRuntime['search']>(async (query) =>
      query === '"тар"' ? responseWith() : broadResponse
    );
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options: vi.fn(async () => {}),
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    await expect(client.search('тар')).resolves.toMatchObject({
      results: [{ title: 'Результат 1' }],
      total: 1
    });
  });

  it('discards an older response after a newer request completes', async () => {
    let resolveOlder: (response: PagefindSearchResponse) => void = () => {};
    const olderResponse = new Promise<PagefindSearchResponse>((resolve) => {
      resolveOlder = resolve;
    });
    const options = vi.fn(async () => {});
    const search = vi.fn<PagefindRuntime['search']>((query) =>
      query === 'старый'
        ? olderResponse
        : Promise.resolve(
            responseWith({
              url: '/news/new/',
              excerpt: 'Новый результат',
              meta: {
                title: 'Новый',
                sectionId: 'news',
                sectionLabel: 'Новости'
              }
            })
          )
    );
    const runtime: PagefindRuntime = {
      init: vi.fn(async () => {}),
      options,
      preload: vi.fn(async () => {}),
      search
    };
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const olderRequest = client.search('старый');
    await vi.waitFor(() => expect(search).toHaveBeenCalledWith('старый'));
    const newerResult = await client.search('новый');
    resolveOlder(
      responseWith({
        url: '/news/old/',
        excerpt: 'Старый результат',
        meta: {
          title: 'Старый',
          sectionId: 'news',
          sectionLabel: 'Новости'
        }
      })
    );

    expect(newerResult?.query).toBe('новый');
    await expect(olderRequest).resolves.toBeUndefined();
  });

  it('ranks distinct parts with pages in one batch, paginates, and explains only matched aliases', async () => {
    const results = trackedResponseWith(
      validResult(1),
      parcel('SHV-A10', 'shv'),
      parcel('SHP-A10', 'shp', 'SHP-A11'),
      validResult(2)
    );
    const search = vi.fn<PagefindRuntime['search']>(async (query) =>
      query === 'a11' || query === 'shp-a11'
        ? responseWith(parcel('SHP-A10', 'shp', 'SHP-A11'))
        : results.response
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => ({
        init: async () => {},
        options: async () => {},
        preload: async () => {},
        search
      })
    });

    const first = await client.search(' a10 ', 2);
    const expanded = await client.search(' a10 ', 4);
    expect(first).toMatchObject({
      state: 'ready',
      total: 4,
      results: [
        { title: 'Результат 1' },
        { title: 'SHV-A10', url: '/map/?p=SHV-A10', matchContext: 'Шелково Вилладж' }
      ]
    });
    expect(expanded).toMatchObject({
      total: 4,
      results: [
        { title: 'Результат 1' },
        { title: 'SHV-A10' },
        { title: 'SHP-A10', url: '/map/?p=SHP-A10', matchContext: 'Шелково Парк' },
        { title: 'Результат 2' }
      ]
    });
    expect(dataCallCount(results.data)).toBe(4);
    const alias = await client.search('shp-a11', 1);
    expect(alias).toMatchObject({
      total: 1,
      results: [{ title: 'SHP-A10', matchContext: 'Шелково Парк · также SHP-A11' }]
    });
    const shortAlias = await client.search('a11', 1);
    expect(shortAlias).toMatchObject({
      results: [{ title: 'SHP-A10', matchContext: 'Шелково Парк · также SHP-A11' }]
    });
    expect(search.mock.calls).toMatchInlineSnapshot(`
      [
        [
          "a10",
        ],
        [
          "a10",
        ],
        [
          "shp-a11",
        ],
        [
          "a11",
        ],
      ]
    `);
  });

  it('keeps the offer caption and matched alias together in site search only', async () => {
    const caption = 'В продаже · 12\u00a0сот. · 4\u00a0500\u00a0000\u00a0₽';
    const { runtime } = runtimeWith(
      responseWith({
        ...parcel('SHP-A10', 'shp', 'SHP-A11'),
        filters: { parcelCaption: [caption] }
      })
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const context = 'Шелково Парк · также SHP-A11';
    await expect(client.search('A11')).resolves.toMatchObject({
      results: [{ url: '/map/?p=SHP-A10', matchContext: `${caption} · ${context}` }]
    });
    await expect(client.searchParcelSuggestions('A11', 1)).resolves.toMatchObject([
      { matchContext: context }
    ]);
  });

  it('refreshes the alias explanation when the full input changes but the Pagefind query does not', async () => {
    const { runtime, search } = runtimeWith(
      responseWith({
        raw_url: '/map/?p=SHP-A10',
        meta: { title: 'SHP-A10', part: 'shp', aliases: 'SHP-A11', sectionId: 'parcels' }
      })
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const broad = await client.search('SHP-A11 x');
    const exact = await client.search('SHP-A11');
    expect(search.mock.calls).toEqual([['SHP-A11'], ['SHP-A11']]);
    expect(broad).toMatchObject({ results: [{ matchContext: 'Шелково Парк' }] });
    expect(exact).toMatchObject({
      results: [{ title: 'SHP-A10', matchContext: 'Шелково Парк · также SHP-A11' }]
    });
  });

  it('uses plain text search for numbers and code prefixes, and retries a failed designation search', async () => {
    const search = vi.fn<PagefindRuntime['search']>(async () => responseWith(validResult(1)));
    search.mockRejectedValueOnce(new Error('search failed'));
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => ({
        init: async () => {},
        options: async () => {},
        preload: async () => {},
        search
      })
    });
    await expect(client.search('L43')).rejects.toThrow('search failed');
    await expect(client.search('L43')).resolves.toMatchObject({ total: 1 });
    for (const query of ['43', 'SHR-L', 'SHR-L43X']) {
      const response = await client.search(query);
      expect(response?.state === 'ready' && response.results[0]?.section.id).toBe('news');
    }
    expect(search.mock.calls.filter(([query]) => query === 'L43')).toHaveLength(2);
    expect(search.mock.calls.filter(([query]) => query === 'SHR-L')).toHaveLength(1);
  });

  it('drops an older parcel response after a newer designation finishes', async () => {
    const older = Promise.withResolvers<PagefindSearchResponse>();
    const search = vi.fn<PagefindRuntime['search']>(async (query) => {
      if (query === 'L43') {
        return older.promise;
      }
      return responseWith({
        raw_url: '/map/?p=SHP-A10',
        meta: { title: 'SHP-A10', part: 'shp', sectionId: 'parcels' }
      });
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
    const pending = client.search('L43');
    await vi.waitFor(() => expect(search).toHaveBeenCalledWith('L43'));
    await expect(client.search('A10')).resolves.toMatchObject({
      results: [{ title: 'SHP-A10' }]
    });
    older.resolve(
      responseWith({
        raw_url: '/map/?p=SHR-L43',
        meta: { title: 'SHR-L43', part: 'shr', sectionId: 'parcels' }
      })
    );
    await expect(pending).resolves.toBeUndefined();
  });

  it('filters suggestions in Pagefind and keeps longer matches for a full code within the limit', async () => {
    const tracked = trackedResponseWith(
      parcel('SHF-V1', 'shf', 'SHF-V19'),
      parcel('SHF-V10', 'shf'),
      parcel('SHF-V11', 'shf')
    );
    const { runtime, search } = runtimeWith(tracked.response);
    const loadPagefind = vi.fn(async () => runtime);
    const client = createPagefindSearchClient({ available: true, loadPagefind });

    await expect(client.searchParcelSuggestions(' V ', 2)).resolves.toEqual([]);
    await expect(client.searchParcelSuggestions('V1', 0)).resolves.toEqual([]);
    expect(loadPagefind).not.toHaveBeenCalled();

    const results = await client.searchParcelSuggestions(' shf-v1 ', 2);
    expect(search).toHaveBeenCalledWith('shf-v1', { filters: { section: 'parcels' } });
    expect(search).toHaveBeenCalledWith('"shf-v1"', { filters: { section: 'parcels' } });
    expect(results.map(({ title }) => title)).toEqual(['SHF-V1', 'SHF-V10']);
    expect(dataCallCount(tracked.data)).toBe(2);
  });

  it('ranks exact parcel numbers before longer matches without loading extra fragments', async () => {
    const tracked = trackedResponseWith(
      parcel('SHV-A38', 'shv'),
      parcel('SHP-A3', 'shp'),
      parcel('SHV-A3', 'shv')
    );
    const { runtime, search } = runtimeWith(tracked.response);
    search.mockImplementation(async (query) =>
      query === '"A3"' ? { results: tracked.response.results.slice(1).reverse() } : tracked.response
    );
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const matches = await client.searchParcelSuggestions('A3', 2);
    expect(matches.map(({ title }) => title)).toEqual(['SHP-A3', 'SHV-A3']);
    expect(tracked.data[0]).not.toHaveBeenCalled();
  });

  it('shares the engine while keeping simultaneous suggestions and the dialog cache independent', async () => {
    const tracked = trackedResponseWith(parcel('SHF-V1', 'shf', 'SHF-V19'));
    const { runtime, init, search } = runtimeWith(tracked.response);
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });

    const [dialog, primary, alias] = await Promise.all([
      client.search('V1'),
      client.searchParcelSuggestions('V1', 8),
      client.searchParcelSuggestions('v19', 8)
    ]);
    expect(dialog).toMatchObject({ state: 'ready', results: [{ title: 'SHF-V1' }] });
    expect(primary).toMatchObject([{ title: 'SHF-V1', matchContext: 'Шелково Форест' }]);
    expect(alias).toMatchObject([
      { title: 'SHF-V1', matchContext: 'Шелково Форест · также SHF-V19' }
    ]);
    expect(search).toHaveBeenCalledWith('V1');
    await client.search('V1');
    expect(dataCallCount(tracked.data)).toBe(3);
    expect(init).toHaveBeenCalledOnce();
  });

  it('reports suggestion failures separately from a successful empty result', async () => {
    const { runtime, search } = runtimeWith(responseWith());
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    const failure = new Error('Index unavailable');
    search.mockRejectedValueOnce(failure);

    await expect(client.searchParcelSuggestions('V1', 8)).rejects.toBe(failure);
    await expect(client.searchParcelSuggestions('V1', 8)).resolves.toEqual([]);
  });

  it('does not suggest a shorter designation for an unknown number, including a full code', async () => {
    const { runtime } = runtimeWith(responseWith(parcel('SHR-V9', 'shr', 'SHR-V91')));
    const client = createPagefindSearchClient({
      available: true,
      loadPagefind: async () => runtime
    });
    await expect(client.searchParcelSuggestions('V9999', 8)).resolves.toEqual([]);
    await expect(client.searchParcelSuggestions('SHR-V9999', 8)).resolves.toEqual([]);
    await expect(client.searchParcelSuggestions('91', 8)).resolves.toMatchObject([
      { title: 'SHR-V9' }
    ]);
  });
});
