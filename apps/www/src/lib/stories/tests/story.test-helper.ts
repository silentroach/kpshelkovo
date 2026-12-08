import type { NewsStoryEntry } from '../entry.types';
import { mapRawNewsStory } from '../mapper';
import { RawNewsStorySchema } from '../raw-schema';
import type { NewsStory, NewsStoryStatus } from '../types';

export const newsStoryEntry = (
  id = 'road-works',
  status: NewsStoryStatus = 'ongoing'
): NewsStoryEntry => ({
  id,
  data: RawNewsStorySchema.parse({
    title: 'Ремонт дороги',
    summary: 'Ход ремонта и сроки работ.',
    status
  }),
  body: 'Работы продолжаются. [Первое сообщение](/news/2026/05/road/).'
});

export const newsStory = (id = 'road-works', status: NewsStoryStatus = 'ongoing'): NewsStory =>
  mapRawNewsStory(newsStoryEntry(id, status), new Map());
