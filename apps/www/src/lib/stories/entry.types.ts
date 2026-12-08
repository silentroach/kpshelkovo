import type { RawNewsStory } from './raw-schema';

export interface NewsStoryEntry {
  readonly id: string;
  readonly data: RawNewsStory;
  readonly body?: string;
}
