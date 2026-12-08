import type { PreprocessedSiteMarkdownBody } from '@/lib/markdown/render';
import type { NewsArticle } from '@/lib/news/types';

export type NewsStoryStatus = 'ongoing' | 'completed';

export interface NewsStory {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly status: NewsStoryStatus;
  /** Date of the latest information in the editorial summary, in YYYY-MM-DD format. */
  readonly asOf: string;
  readonly body: PreprocessedSiteMarkdownBody;
  readonly url: string;
  readonly markdownUrl: string;
}

export interface NewsStoryRef {
  readonly id: string;
  readonly title: string;
  readonly status: NewsStoryStatus;
  readonly asOf: string;
  readonly url: string;
  readonly markdownUrl: string;
}

export interface NewsStoryPage {
  readonly story: NewsStory;
  readonly articles: readonly NewsArticle[];
  readonly latestPublishedIso: string;
}
