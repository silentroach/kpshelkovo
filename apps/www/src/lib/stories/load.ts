import { getCollection } from 'astro:content';

import { loadSiteMentionRegistry } from '@/lib/mentions/registry';

import type { NewsStoryEntry } from './entry.types';
import { mapRawNewsStory } from './mapper';
import type { NewsStory } from './types';

let cache: Promise<readonly NewsStory[]> | undefined;

export const loadNewsStories = (): Promise<readonly NewsStory[]> => {
  cache ??= Promise.all([
    getCollection('newsStories') as Promise<readonly NewsStoryEntry[]>,
    loadSiteMentionRegistry()
  ]).then(([entries, registry]) =>
    entries
      .map((entry) => mapRawNewsStory(entry, registry))
      .sort((a, b) => a.id.localeCompare(b.id, 'en'))
  );
  return cache;
};
