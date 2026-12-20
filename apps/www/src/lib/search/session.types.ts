import type { SearchReadyResponse, SearchResult } from './client.types';

export interface SearchRequest {
  readonly mode: 'initial' | 'more';
  readonly limit: number;
}

export interface SearchFailure {
  readonly request: SearchRequest;
  readonly retryable: boolean;
}

export type SearchCompleted = (
  response: SearchReadyResponse,
  mode: SearchRequest['mode'],
  previous: readonly SearchResult[]
) => void;
