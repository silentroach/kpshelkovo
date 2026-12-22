import { describe, expect, it, vi } from 'vitest';

import type { SearchClient, SearchReadyResponse } from '../client.types';
import { SearchResultLoadError } from '../result-load-error';
import { SearchSession } from '../session.svelte';

const batch = (size: number): SearchReadyResponse => ({
  state: 'ready',
  query: 'вода',
  searchQuery: 'вода',
  total: 18,
  results: Array.from({ length: size }, (_, index) => ({
    url: `/news/${index}/`,
    title: String(index),
    section: { id: 'news', label: 'Новости' },
    subResults: []
  }))
});

describe('SearchSession', () => {
  it('keeps the last batch until the failed limit succeeds and then resumes pagination', async () => {
    const first = batch(8);
    const error = new SearchResultLoadError(new Error('fragment'));
    const pending = Promise.withResolvers<SearchReadyResponse>();
    const search = vi
      .fn<SearchClient['search']>()
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(error)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(batch(18));
    const session = new SearchSession(search);
    await session.prepare('вода')?.();
    await session.loadMore();
    await session.loadMore();
    expect(search).toHaveBeenCalledTimes(2);
    await session.retry();
    await session.loadMore();
    expect(search).toHaveBeenCalledTimes(3);
    expect(session.response).toBe(first);

    const retry = session.retry();
    await session.retry();
    await session.loadMore();
    expect(search).toHaveBeenCalledTimes(4);
    const expanded = batch(16);
    pending.resolve(expanded);
    await retry;
    expect(session.response).toBe(expanded);
    await session.loadMore();
    await session.loadMore();
    expect(search.mock.calls.map(([query, limit]) => `${query}:${limit}`)).toMatchInlineSnapshot(`
      [
        "вода:8",
        "вода:16",
        "вода:16",
        "вода:16",
        "вода:24",
      ]
    `);
  });

  it.each(['change', 'reopen'])('ignores a late retry during debounce after %s', async (action) => {
    const pending = Promise.withResolvers<SearchReadyResponse>();
    const search = vi
      .fn<SearchClient['search']>()
      .mockRejectedValueOnce(new SearchResultLoadError(new Error('fragment')))
      .mockReturnValueOnce(pending.promise);
    const session = new SearchSession(search);
    await session.prepare('вода')?.();
    const completed = vi.fn();
    const retry = session.retry(completed);
    if (action === 'reopen') {
      session.reset();
    }
    session.prepare(action === 'reopen' ? 'вода' : 'газ');
    pending.resolve(batch(8));
    await retry;
    expect(completed).not.toHaveBeenCalled();
    expect(session.viewState).toBe('loading');
    expect(session.response).toBeUndefined();
  });

  it('does not retry an engine failure', async () => {
    const search = vi.fn<SearchClient['search']>().mockRejectedValue(new Error('engine'));
    const session = new SearchSession(search);
    await session.prepare('вода')?.();
    await session.retry();
    expect(session.failure?.retryable).toBe(false);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
