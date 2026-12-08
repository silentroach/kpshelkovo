import type { NewsArticle } from '@/lib/news/types';

import type { NewsStory, NewsStoryPage } from './types';

export const buildStoryPages = (
  stories: readonly NewsStory[],
  articles: readonly NewsArticle[]
): readonly NewsStoryPage[] =>
  stories
    .map((story): NewsStoryPage => {
      const chronology = articles
        .filter((article) => article.stories.some((ref) => ref.id === story.id))
        .sort(
          (a, b) =>
            a.publishedAt.valueOf() - b.publishedAt.valueOf() || a.id.localeCompare(b.id, 'en')
        );
      const latest = chronology.at(-1);
      if (!latest) {
        throw new Error(`news story "${story.id}" has no linked articles`);
      }

      return { story, articles: chronology, latestPublishedIso: latest.publishedIso };
    })
    .sort(
      (a, b) =>
        Date.parse(b.latestPublishedIso) - Date.parse(a.latestPublishedIso) ||
        a.story.id.localeCompare(b.story.id, 'en')
    );
