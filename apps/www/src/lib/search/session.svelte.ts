import { SEARCH_RESULT_DEFAULT_LIMIT } from './client.types';
import type { SearchClient, SearchReadyResponse, SearchResponse } from './client.types';
import { SearchResultLoadError } from './result-load-error';
import type { SearchCompleted, SearchFailure, SearchRequest } from './session.types';

export class SearchSession {
  public query = $state('');
  public response = $state.raw<SearchReadyResponse>();
  public limit = $state(0);
  public failure = $state.raw<SearchFailure>();
  public pending = $state.raw<SearchRequest>();
  public devUnavailable = $state(false);

  public constructor(private readonly search: SearchClient['search']) {}

  public get hasMore(): boolean {
    return this.pending?.mode !== 'initial' && this.limit < (this.response?.total ?? 0);
  }

  public get viewState() {
    if (this.devUnavailable) {
      return 'dev-unavailable';
    }
    if (this.failure?.request.mode === 'initial') {
      return 'error';
    }
    if (this.response?.results.length) {
      return 'results';
    }
    if (this.pending) {
      return 'loading';
    }
    if (this.response) {
      return this.response.total > 0 ? 'results' : 'empty';
    }
    return 'initial';
  }

  public reset(query = ''): void {
    this.query = query;
    this.pending = undefined;
    this.response = undefined;
    this.limit = 0;
    this.failure = undefined;
    this.devUnavailable = false;
  }

  // Invalidate the old request immediately, before the input debounce expires.
  public prepare(query: string, completed?: SearchCompleted): (() => Promise<void>) | undefined {
    if (!query.trim()) {
      this.reset(query);
      return;
    }
    this.query = query;
    this.failure = undefined;
    this.devUnavailable = false;
    const request: SearchRequest = { mode: 'initial', limit: SEARCH_RESULT_DEFAULT_LIMIT };
    this.pending = request;
    return async () => {
      if (this.pending === request) {
        await this.run(request, completed);
      }
    };
  }

  public async loadMore(): Promise<void> {
    if (this.pending || this.failure || !this.hasMore) {
      return;
    }
    await this.run({ mode: 'more', limit: this.limit + SEARCH_RESULT_DEFAULT_LIMIT });
  }

  public async retry(completed?: SearchCompleted): Promise<void> {
    if (this.pending || !this.failure?.retryable) {
      return;
    }
    await this.run(this.failure.request, completed);
  }

  private async run(request: SearchRequest, completed?: SearchCompleted): Promise<void> {
    this.pending = request;
    let response: SearchResponse | undefined;
    try {
      response = await this.search(this.query, request.limit);
    } catch (error) {
      if (this.pending !== request) {
        return;
      }
      if (request.mode === 'initial') {
        this.reset(this.query);
      }
      this.pending = undefined;
      this.failure = { request, retryable: error instanceof SearchResultLoadError };
      return;
    }
    if (this.pending !== request) {
      return;
    }
    if (!response || response.state === 'devUnavailable') {
      if (request.mode === 'more') {
        this.pending = undefined;
      } else if (response) {
        this.reset(this.query);
        this.devUnavailable = true;
      }
      return;
    }

    const previous = this.response?.results ?? [];
    this.pending = undefined;
    this.failure = undefined;
    this.response = response;
    this.limit = request.limit;
    completed?.(response, request.mode, previous);
  }
}
