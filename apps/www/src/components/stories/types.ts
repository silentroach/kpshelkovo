import type { NewsStoryPage, NewsStoryRef } from '@/lib/stories/types';

export interface StoryStatusProps {
  readonly status: NewsStoryRef['status'];
}

export interface NewsStoriesProps {
  readonly stories: readonly NewsStoryRef[];
}

export interface StoryPageProps {
  readonly page: NewsStoryPage;
}
