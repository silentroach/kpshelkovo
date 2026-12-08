import { beforeAll, describe, expect, it } from 'vitest';

import { buildStoryPages } from '@/lib/stories/chronology';
import { newsStory } from '@/lib/stories/tests/story.test-helper';

import {
  createTestNewsDatasetBuilder,
  newsArticleEntry,
  newsAuthorEntry
} from '../load.test-helper';
import { RawNewsArticleSchema } from '../raw-schema';

let buildNewsDataset: ReturnType<typeof createTestNewsDatasetBuilder>;

beforeAll(async () => {
  Object.assign(import.meta.env, { SITE: 'https://example.com', BASE_URL: '/' });
  buildNewsDataset = createTestNewsDatasetBuilder((await import('../load')).buildNewsDataset);
});

const authors = [newsAuthorEntry({ id: 'ig', name: 'Редакция' })];
const articleInput = {
  id: '2026/05/road',
  title: 'Начался ремонт',
  summary: 'Работы на дороге.',
  date: '04.05.2026 10:00'
};

describe('news story references', () => {
  it('normalizes omitted links and story snapshots to empty arrays', () => {
    const data = buildNewsDataset(authors, [newsArticleEntry(articleInput)]);

    expect({ article: data.articles[0]?.stories, dataset: data.stories }).toEqual({
      article: [],
      dataset: []
    });
  });

  it('resolves every story with its current status without copying bodies or chronologies', () => {
    const stories = [newsStory('road-works'), newsStory('meeting', 'completed')];
    const data = buildNewsDataset(
      authors,
      [newsArticleEntry({ ...articleInput, stories: ['road-works', 'meeting'] })],
      { stories }
    );

    expect(data.articles[0]?.stories).toMatchInlineSnapshot(`
      [
        {
          "asOf": "2026-12-08",
          "id": "road-works",
          "markdownUrl": "/stories/road-works/index.md",
          "status": "ongoing",
          "title": "Ремонт дороги",
          "url": "/stories/road-works/",
        },
        {
          "asOf": "2026-12-08",
          "id": "meeting",
          "markdownUrl": "/stories/meeting/index.md",
          "status": "completed",
          "title": "Ремонт дороги",
          "url": "/stories/meeting/",
        },
      ]
    `);
    expect(data.stories).toBe(stories);
    expect(
      buildStoryPages(data.stories, data.articles).map((page) => page.articles.map(({ id }) => id))
    ).toEqual([['2026/05/road'], ['2026/05/road']]);
  });

  it('updates links in old news when the editorial story status changes', () => {
    const article = newsArticleEntry({ ...articleInput, stories: ['road-works'] });
    const before = buildNewsDataset(authors, [article], { stories: [newsStory()] });
    const after = buildNewsDataset(authors, [article], {
      stories: [newsStory('road-works', 'completed')]
    });

    expect([before.articles[0]?.stories[0]?.status, after.articles[0]?.stories[0]?.status]).toEqual(
      ['ongoing', 'completed']
    );
    expect(after.articles[0]?.publishedIso).toBe(before.articles[0]?.publishedIso);
  });

  it('rejects unknown story IDs eagerly with the article and story in the error', () => {
    expect(() =>
      buildNewsDataset(authors, [newsArticleEntry({ ...articleInput, stories: ['missing-story'] })])
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: news article "2026/05/road" references missing story "missing-story"]`
    );
  });

  it('rejects duplicate raw references and identifies the repeated story and field', () => {
    const parsed = RawNewsArticleSchema.safeParse({
      ...articleInput,
      author: 'ig',
      stories: ['road-works', 'road-works']
    });
    if (parsed.success) {
      throw new Error('Expected duplicate story references to fail');
    }

    expect(parsed.error.issues.map(({ path, message }) => ({ path, message })))
      .toMatchInlineSnapshot(`
        [
          {
            "message": "duplicate news story reference \"road-works\"",
            "path": [
              "stories",
              1,
            ],
          },
        ]
      `);
  });
});
