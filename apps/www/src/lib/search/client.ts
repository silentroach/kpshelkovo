import { parcelMatchContext, parcelNumber } from '@/lib/parcels/designation';
import { PARCEL_CODE } from '@/lib/parcels/schema';

import type {
  PagefindClientDependencies,
  LoadedPagefindResult,
  NormalizedPagefindExcerpt,
  PagefindOptions,
  PagefindResultReference,
  PagefindRuntime,
  PagefindSearchClient,
  PagefindSearchResponse
} from './client.internal.types';
import type { SearchResponse, SearchResult, SearchSubResult } from './client.types';
import { SEARCH_QUERY_MAX_LENGTH, SEARCH_RESULT_DEFAULT_LIMIT } from './client.types';
import { normalizeSearchHighlightQuery, SEARCH_HIGHLIGHT_PARAM } from './highlight';
import { SearchResultLoadError } from './result-load-error';

const pagefindEntrypoint = '/search/pagefind.js';
const excerptCutMarker = '<!--pagefind-excerpt-cut-->';
const canonicalUrlBase = 'https://kpshelkovo.online';
const prefixFallbackMaxLength = 3;
const parcelDesignation = /^(?:(?:SHR|SHF|SHP|SHV)-[A-Z]+[0-9]*|[A-Z]+[0-9]+)$/;
const pagefindOptions = {
  excerptEllipsis: excerptCutMarker,
  highlightParam: SEARCH_HIGHLIGHT_PARAM,
  ranking: {
    metaWeights: {
      sectionId: 0,
      sectionLabel: 0,
      publishedAt: 0,
      tags: 1.75,
      aliases: 3
    }
  }
} as const satisfies PagefindOptions;

const cleanText = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return;
  }

  return value.replace(/\s+/gu, ' ').trim() || undefined;
};

/**
 * Trusted HTML boundary: Pagefind 1.6.0 escapes source text before adding
 * highlight <mark> elements and the configured raw edge marker. Recognize the
 * exact marker before decoding so an escaped literal stays authored text.
 * Raw content and arbitrary metadata never pass through this helper.
 */
const trustedPagefindExcerpt = (value: unknown): NormalizedPagefindExcerpt | undefined => {
  const excerpt = cleanText(value);
  if (!excerpt) {
    return;
  }

  const cutStart = excerpt.startsWith(excerptCutMarker);
  const cutEnd = excerpt.endsWith(excerptCutMarker);
  const html = excerpt
    .slice(cutStart ? excerptCutMarker.length : 0, cutEnd ? -excerptCutMarker.length : undefined)
    .trim();
  if (!html) {
    return;
  }

  return { html, cutStart, cutEnd };
};

const asRecord = (value: unknown): Readonly<Record<string, unknown>> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return;
  }

  return value as Readonly<Record<string, unknown>>;
};

const pagefindScore = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(value, 0) : 0;

const asStringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const newsTagContext = (value: unknown): string | undefined => {
  const labels = cleanText(value)
    ?.split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  if (!labels?.length) {
    return;
  }

  const prefix = labels.length === 1 ? 'Тема новости' : 'Темы новости';
  return `${prefix}: ${labels.join(', ')}.`;
};

const normalizeUrl = (value: unknown, preserveAnchor = false): string | undefined => {
  const rawUrl = cleanText(value);
  if (!rawUrl) {
    return;
  }

  try {
    const url = new URL(rawUrl, canonicalUrlBase);
    if (url.origin !== canonicalUrlBase) {
      return;
    }

    const pathname = url.pathname.replace(/\/(?:index\.html)?$/u, '') || '/';
    return `${pathname}${normalizeSearchHighlightQuery(url.search)}${
      preserveAnchor ? url.hash : ''
    }`;
  } catch {
    return;
  }
};

const normalizeSubResults = (value: unknown, pageUrl: string): readonly SearchSubResult[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    const rawSubResult = asRecord(item);
    const url = normalizeUrl(rawSubResult?.url, true);
    const title = cleanText(rawSubResult?.title);
    if (!url || !title || url.split('#')[0] !== pageUrl) {
      return [];
    }

    return [
      {
        url,
        title,
        excerptHtml: trustedPagefindExcerpt(rawSubResult?.excerpt)?.html
      }
    ];
  });
};

const normalizeResult = (
  value: unknown,
  reference: PagefindResultReference
): SearchResult | undefined => {
  const rawResult = asRecord(value);
  const meta = asRecord(rawResult?.meta);
  const url = normalizeUrl(rawResult?.url);
  const title = cleanText(meta?.title);
  const sectionId = cleanText(meta?.sectionId);
  const sectionLabel = cleanText(meta?.sectionLabel);
  if (!url || !title || !sectionId || !sectionLabel) {
    return;
  }

  const matchedMetaFields = asStringList(reference.matchedMetaFields);
  const matchContext =
    (!Array.isArray(reference.words) || reference.words.length === 0) &&
    matchedMetaFields.includes('tags')
      ? newsTagContext(meta?.tags)
      : undefined;
  const description = cleanText(meta?.description);
  // Pagefind joins the catalog heading and prices, repeating the result title.
  const excerpt =
    matchContext || (sectionId === 'buy' && description)
      ? undefined
      : trustedPagefindExcerpt(rawResult?.excerpt);

  return {
    url,
    title,
    description,
    section: {
      id: sectionId,
      label: sectionLabel
    },
    publishedAt: cleanText(meta?.publishedAt),
    matchContext,
    excerptHtml: excerpt?.html,
    excerptCutStart: excerpt?.cutStart,
    excerptCutEnd: excerpt?.cutEnd,
    subResults: normalizeSubResults(rawResult?.sub_results, url)
  };
};

const normalizeParcelResult = (
  value: unknown,
  query: string,
  suggestion = false
): SearchResult | undefined => {
  const rawResult = asRecord(value);
  const meta = asRecord(rawResult?.meta);
  const title = cleanText(meta?.title);
  const part = cleanText(meta?.part);
  if (!title || !PARCEL_CODE.test(title) || !part) {
    return;
  }
  if ((cleanText(rawResult?.raw_url) ?? cleanText(rawResult?.url)) !== `/map?p=${title}`) {
    return;
  }

  const aliases = asStringList(cleanText(meta?.aliases)?.split(','));
  // Pagefind может сократить неизвестный запрос до знакомого слова (V9999 → V9).
  // В автодополнении оставляем только продолжения номера, кода или алиаса.
  if (
    suggestion &&
    ![title, ...aliases].some((code) => {
      const number = parcelNumber(code);
      return (
        code.startsWith(query) ||
        number.startsWith(query) ||
        number.replace(/^[A-Z]+/, '').startsWith(query)
      );
    })
  ) {
    return;
  }
  const matchContext = parcelMatchContext(part, aliases, query);
  if (!matchContext) {
    return;
  }
  const caption = suggestion
    ? undefined
    : asStringList(asRecord(rawResult?.filters)?.parcelCaption)[0];
  return {
    url: `/map?p=${title}`,
    title,
    section: { id: 'parcels', label: 'Участки' },
    matchContext: caption ? `${caption} · ${matchContext}` : matchContext,
    subResults: []
  };
};

const publishedDate = (value: string): Date | undefined => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const elapsedCalendarMonths = (date: Date, now: Date): number =>
  Math.max(
    0,
    (now.getUTCFullYear() - date.getUTCFullYear()) * 12 + now.getUTCMonth() - date.getUTCMonth()
  );

const elapsedFullYears = (date: Date, now: Date): number => {
  const beforeAnniversary =
    now.getUTCMonth() < date.getUTCMonth() ||
    (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate());

  return Math.max(0, now.getUTCFullYear() - date.getUTCFullYear() - (beforeAnniversary ? 1 : 0));
};

const newsRecencyFactor = (months: number): number => {
  const bonuses = [0.15, 0.1, 0.06, 0.03] as const;
  return 1 + (bonuses[months] ?? 0);
};

const recencyFactor = (result: SearchResult, now: Date): number => {
  if (!result.publishedAt) {
    return 1;
  }

  const date = publishedDate(result.publishedAt);
  if (!date) {
    return 1;
  }

  switch (result.section.id) {
    case 'news':
      return newsRecencyFactor(elapsedCalendarMonths(date, now));
    case 'meetings':
      return Math.max(0.5, 0.8 ** elapsedFullYears(date, now));
    default:
      return 1;
  }
};

const rankResults = (loaded: readonly LoadedPagefindResult[], now: Date): readonly SearchResult[] =>
  loaded
    .map((item, index) => ({
      index,
      result: item.result,
      score: item.score * recencyFactor(item.result, now)
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((item) => item.result);

const normalizeQuery = (query: string): string =>
  Array.from(query.replace(/\s+/gu, ' ').trim()).slice(0, SEARCH_QUERY_MAX_LENGTH).join('');

const tokenLength = (token: string): number => Array.from(token).length;

const comparableWord = (word: string): string =>
  word.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('ru');

const textHasForwardPrefix = (value: unknown, token: string): boolean =>
  typeof value === 'string' &&
  (value.match(/[\p{L}\p{N}]+/gu) ?? []).some((word) => comparableWord(word).startsWith(token));

const asPagefindLocations = (value: unknown): readonly number[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is number =>
          typeof item === 'number' && Number.isSafeInteger(item) && item >= 0
      )
    : [];

const hasForwardPrefixMatch = (
  value: unknown,
  reference: PagefindResultReference,
  token: string
): boolean => {
  const rawResult = asRecord(value);
  const content = cleanText(rawResult?.content)?.split(' ') ?? [];
  const resultLocations = asPagefindLocations(rawResult?.locations);
  const locations = resultLocations.length ? resultLocations : asPagefindLocations(reference.words);
  const comparableToken = comparableWord(token);

  if (locations.some((location) => textHasForwardPrefix(content[location], comparableToken))) {
    return true;
  }

  const meta = asRecord(rawResult?.meta);
  return asStringList(reference.matchedMetaFields).some((field) =>
    textHasForwardPrefix(meta?.[field], comparableToken)
  );
};

const pagefindTokens = (query: string): readonly string[] =>
  query.split(' ').filter((token) => (token.match(/[\p{L}\p{N}]/gu)?.length ?? 0) > 1);

const pagefindQuery = (query: string): string => pagefindTokens(query).join(' ');

const exactSingleToken = (query: string): string | undefined => {
  const words = query.match(/[\p{L}\p{N}]+/gu);
  return words?.length === 1 ? words[0]?.toLocaleLowerCase('ru') : undefined;
};

const normalizeResultLimit = (limit?: number): number => {
  if (limit === undefined || !Number.isFinite(limit)) {
    return SEARCH_RESULT_DEFAULT_LIMIT;
  }

  return Math.max(Math.trunc(limit), 1);
};

const cacheableResultId = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !value || value.trim() !== value) {
    return;
  }

  return value;
};

const loadResultData = async (reference: PagefindResultReference): Promise<unknown> => {
  try {
    return await reference.data();
  } catch (cause) {
    throw new SearchResultLoadError(cause);
  }
};

const searchPagefind = async (
  pagefind: PagefindRuntime,
  query: string,
  searchExactToken: (token: string) => Promise<PagefindSearchResponse>
): Promise<readonly PagefindResultReference[]> => {
  const broadSearch = pagefind.search(query);
  const token = exactSingleToken(query);
  if (!token) {
    return (await broadSearch).results;
  }

  const [broadResponse, exactResponse] = await Promise.all([broadSearch, searchExactToken(token)]);
  if (tokenLength(token) > prefixFallbackMaxLength) {
    if (exactResponse.results.length) {
      return broadResponse.results;
    }

    const [firstResult, ...remainingResults] = broadResponse.results;
    if (!firstResult) {
      return [];
    }

    // Pagefind uses either forward extensions or one inverse prefix for the
    // whole term, so the first result identifies the direction of the set.
    const firstData = await loadResultData(firstResult);
    return hasForwardPrefixMatch(firstData, firstResult, token)
      ? [{ ...firstResult, data: async () => firstData }, ...remainingResults]
      : [];
  }
  if (!exactResponse.results.length) {
    return broadResponse.results;
  }

  const exactResultsById = new Map(
    exactResponse.results.flatMap((reference) => {
      const id = cacheableResultId(reference.id);
      return id ? [[id, reference] as const] : [];
    })
  );
  const exactResults = broadResponse.results.flatMap((reference) => {
    const id = cacheableResultId(reference.id);
    const exactReference = id ? exactResultsById.get(id) : undefined;
    return exactReference
      ? [
          {
            id: reference.id,
            matchedMetaFields: exactReference.matchedMetaFields,
            score: reference.score,
            words: exactReference.words,
            data: exactReference.data
          } satisfies PagefindResultReference
        ]
      : [];
  });

  return exactResults.length ? exactResults : broadResponse.results;
};

const loadGeneratedPagefind = async (): Promise<PagefindRuntime> => {
  const pagefind: PagefindRuntime = await import(/* @vite-ignore */ pagefindEntrypoint);

  return pagefind;
};

const defaultDependencies: PagefindClientDependencies = {
  available: !import.meta.env.DEV || import.meta.env.PAGEFIND_DEV_SNAPSHOT_AVAILABLE,
  loadPagefind: loadGeneratedPagefind
};

export const createPagefindSearchClient = (
  dependencies: PagefindClientDependencies = defaultDependencies
): PagefindSearchClient => {
  let pagefindPromise: Promise<PagefindRuntime> | undefined;
  let latestRequestId = 0;
  let cachedQuery: string | undefined;
  let exactSearchPromise: Promise<PagefindSearchResponse> | undefined;
  let resultCache = new Map<string, Promise<LoadedPagefindResult | undefined>>();

  const loadPagefind = (): Promise<PagefindRuntime> => {
    if (pagefindPromise) {
      return pagefindPromise;
    }

    const promise = dependencies.loadPagefind().then(async (pagefind) => {
      await pagefind.options(pagefindOptions);
      await pagefind.init();
      return pagefind;
    });
    pagefindPromise = promise;
    void promise.catch(() => {
      if (pagefindPromise === promise) {
        pagefindPromise = undefined;
      }
    });

    return promise;
  };

  const init = async (): Promise<void> => {
    if (!dependencies.available) {
      return;
    }

    await loadPagefind();
  };

  const searchExactToken = (
    pagefind: PagefindRuntime,
    token: string
  ): Promise<PagefindSearchResponse> => {
    if (exactSearchPromise) {
      return exactSearchPromise;
    }

    const response = pagefind.search(`"${token}"`);
    exactSearchPromise = response;
    void response.catch(() => {
      if (exactSearchPromise === response) {
        exactSearchPromise = undefined;
      }
    });

    return response;
  };

  const preload = async (rawQuery: string): Promise<void> => {
    const query = pagefindQuery(normalizeQuery(rawQuery));
    if (!dependencies.available || !query) {
      return;
    }

    const pagefind = await loadPagefind();
    await pagefind.preload(query);
  };

  const loadResult = async (
    reference: PagefindResultReference,
    query: string
  ): Promise<LoadedPagefindResult | undefined> => {
    const data = await loadResultData(reference);
    const result =
      cleanText(asRecord(asRecord(data)?.meta)?.sectionId) === 'parcels'
        ? normalizeParcelResult(data, query.toUpperCase())
        : normalizeResult(data, reference);
    return result ? { result, score: pagefindScore(reference.score) } : undefined;
  };

  const loadCachedResult = (
    reference: PagefindResultReference,
    query: string,
    cache: Map<string, Promise<LoadedPagefindResult | undefined>>
  ): Promise<LoadedPagefindResult | undefined> => {
    const id = cacheableResultId(reference.id);
    if (!id) {
      return loadResult(reference, query);
    }

    const cached = cache.get(id);
    if (cached) {
      return cached;
    }

    const result = loadResult(reference, query);
    cache.set(id, result);
    void result.catch(() => {
      if (cache.get(id) === result) {
        cache.delete(id);
      }
    });

    return result;
  };

  const resultCacheFor = (
    query: string
  ): Map<string, Promise<LoadedPagefindResult | undefined>> => {
    if (query !== cachedQuery) {
      cachedQuery = query;
      // The singleton keeps only the current query, including across Astro navigations.
      exactSearchPromise = undefined;
      resultCache = new Map();
    }

    return resultCache;
  };

  const search = async (
    rawQuery: string,
    rawLimit?: number
  ): Promise<SearchResponse | undefined> => {
    const requestId = ++latestRequestId;
    const query = normalizeQuery(rawQuery);
    const effectiveQuery = pagefindQuery(query);
    const isParcelQuery = parcelDesignation.test(query.toUpperCase());

    if (!dependencies.available) {
      return { state: 'devUnavailable', query };
    }

    if (!effectiveQuery) {
      cachedQuery = undefined;
      exactSearchPromise = undefined;
      resultCache = new Map();
      return {
        state: 'ready',
        query,
        searchQuery: effectiveQuery,
        results: [],
        total: 0
      };
    }

    const limit = normalizeResultLimit(rawLimit);
    const queryCache = resultCacheFor(query);
    const pagefind = await loadPagefind();
    if (requestId !== latestRequestId) {
      return;
    }

    const results = isParcelQuery
      ? (await pagefind.search(effectiveQuery)).results
      : await searchPagefind(pagefind, effectiveQuery, (token) =>
          searchExactToken(pagefind, token)
        );
    if (requestId !== latestRequestId) {
      return;
    }

    const loaded = await Promise.all(
      results.slice(0, limit).map((result) => loadCachedResult(result, query, queryCache))
    );
    if (requestId !== latestRequestId) {
      return;
    }

    return {
      state: 'ready',
      query,
      searchQuery: effectiveQuery,
      total: results.length,
      results: rankResults(
        loaded.filter((result): result is LoadedPagefindResult => Boolean(result)),
        dependencies.now?.() ?? new Date()
      )
    };
  };

  const searchParcelSuggestions = async (
    rawQuery: string,
    limit: number
  ): Promise<readonly SearchResult[]> => {
    const query = normalizeQuery(rawQuery);
    if (tokenLength(query) < 2 || !Number.isFinite(limit) || limit < 1) {
      return [];
    }
    if (!dependencies.available) {
      throw new Error('Pagefind is unavailable');
    }

    // Independent inputs share the runtime, but not the dialog's request ID or query cache.
    const pagefind = await loadPagefind();
    const options = { filters: { section: 'parcels' } };
    const code = query.toUpperCase();
    // У длинной позиции с алиасами вес может оказаться выше (SHV-A38 перед A3).
    // Поднимаем точные совпадения до загрузки фрагментов, сохраняя их порядок.
    const [{ results }, exact] = await Promise.all([
      pagefind.search(query, options),
      parcelDesignation.test(code) && /\d$/.test(code)
        ? pagefind.search(`"${query}"`, options)
        : undefined
    ]);
    const ids = new Set(exact?.results.map(({ id }) => id));
    const ordered = ids.size
      ? [...results.filter(({ id }) => ids.has(id)), ...results.filter(({ id }) => !ids.has(id))]
      : results;
    const loaded = await Promise.all(ordered.slice(0, limit).map(loadResultData));
    return loaded.flatMap((data) => normalizeParcelResult(data, code, true) ?? []);
  };

  return { init, preload, search, searchParcelSuggestions };
};

export const pagefindSearchClient = createPagefindSearchClient();
export const searchParcelSuggestions = pagefindSearchClient.searchParcelSuggestions;
