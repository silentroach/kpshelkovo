import type { SearchClient, SearchResult } from './client.types';

export interface PagefindOptions {
  readonly excerptEllipsis: string;
  readonly highlightParam: string;
  readonly ranking: {
    readonly metaWeights: Readonly<Record<string, number>>;
  };
}

export interface NormalizedPagefindExcerpt {
  readonly html: string;
  readonly cutStart: boolean;
  readonly cutEnd: boolean;
}

export interface PagefindResultReference {
  readonly id?: unknown;
  readonly matchedMetaFields?: unknown;
  readonly score?: unknown;
  readonly words?: unknown;
  readonly data: () => Promise<unknown>;
}

export interface LoadedPagefindResult {
  readonly result: SearchResult;
  readonly score: number;
}

export interface PagefindSearchResponse {
  readonly results: readonly PagefindResultReference[];
}

export interface PagefindRuntime {
  readonly init: () => Promise<void>;
  readonly options: (options: PagefindOptions) => Promise<void>;
  readonly preload: (query: string) => Promise<void>;
  readonly search: (
    query: string,
    options?: { readonly filters: Readonly<Record<string, string>> }
  ) => Promise<PagefindSearchResponse>;
}

export interface PagefindSearchClient extends SearchClient {
  readonly searchParcelSuggestions: (
    query: string,
    limit: number
  ) => Promise<readonly SearchResult[]>;
}

export interface PagefindClientDependencies {
  readonly available: boolean;
  readonly loadPagefind: () => Promise<PagefindRuntime>;
  readonly now?: () => Date;
}
