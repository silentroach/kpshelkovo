import { beforeAll, describe, expect, it } from 'vitest';

import { NEWS_LATEST_LIMIT } from '@/lib/news/config';
import {
  createTestNewsDatasetBuilder,
  newsArticleEntry,
  newsAuthorEntry
} from '@/lib/news/load.test-helper';

import { buildStoryPages } from '../chronology';
import { newsStory } from './story.test-helper';

let buildNewsDataset: ReturnType<typeof createTestNewsDatasetBuilder>;

beforeAll(async () => {
  Object.assign(import.meta.env, { SITE: 'https://example.com', BASE_URL: '/' });
  buildNewsDataset = createTestNewsDatasetBuilder(
    (await import('@/lib/news/load')).buildNewsDataset
  );
});

const authors = [newsAuthorEntry({ id: 'ig', name: 'Редакция' })];

describe('story chronology', () => {
  it('uses the latest news publication date for the story', () => {
    const data = buildNewsDataset(
      authors,
      [
        newsArticleEntry({
          id: '2026/05/first',
          title: 'Первая публикация',
          summary: 'Продолжение ожидается.',
          date: '04.05.2026',
          stories: ['road-works']
        }),
        newsArticleEntry({
          id: '2026/05/second',
          title: 'Продолжение',
          summary: 'Новые сведения.',
          date: '05.05.2026',
          stories: ['road-works']
        })
      ],
      { stories: [newsStory()] }
    );
    const page = buildStoryPages(data.stories, data.articles)[0];

    expect({
      articles: page?.articles.map(({ id }) => id),
      latestPublishedIso: page?.latestPublishedIso
    }).toMatchInlineSnapshot(`
      {
        "articles": [
          "2026/05/second",
          "2026/05/first",
        ],
        "latestPublishedIso": "2026-05-05T00:00:00+03:00",
      }
    `);
  });

  it('uses the full article set newest-first, ignoring pinning and the home limit', () => {
    const entries = Array.from({ length: NEWS_LATEST_LIMIT + 3 }, (_, index) =>
      newsArticleEntry({
        id: `2026/05/update-${String(index + 1).padStart(2, '0')}`,
        title: `Этап ${index + 1}`,
        summary: 'Сведения о работах.',
        date: `${String(index + 1).padStart(2, '0')}.05.2026`,
        pinned: index === 0,
        stories: ['road-works']
      })
    );
    const data = buildNewsDataset(authors, entries, { stories: [newsStory()] });
    const originalOrder = data.articles.map(({ id }) => id);
    const page = buildStoryPages(data.stories, data.articles)[0];

    expect(page?.articles.map(({ id }) => id)).toEqual(entries.toReversed().map(({ id }) => id));
    expect(data.home.latest).toHaveLength(NEWS_LATEST_LIMIT);
    expect(data.articles.map(({ id }) => id)).toEqual(originalOrder);
  });

  it('breaks equal dates by article ID and sorts stories by latest publication then story ID', () => {
    const stories = [newsStory('z-story'), newsStory('older-story'), newsStory('a-story')];
    const entries = [
      newsArticleEntry({
        id: '2026/05/z-update',
        title: 'Обновление',
        summary: 'Обновление работ.',
        date: '05.05.2026 12:00',
        pinned: true,
        stories: ['z-story', 'a-story']
      }),
      newsArticleEntry({
        id: '2026/05/a-update',
        title: 'Второе обновление',
        summary: 'Другие сведения о работах.',
        date: '05.05.2026 12:00',
        stories: ['a-story', 'z-story']
      }),
      newsArticleEntry({
        id: '2026/05/early',
        title: 'Начало работ',
        summary: 'Первое сообщение.',
        date: '05.05.2026',
        stories: ['older-story', 'a-story']
      }),
      newsArticleEntry({
        id: '2026/05/beginning',
        title: 'Первое обращение',
        summary: 'Обсуждение работ.',
        date: '04.05.2026',
        stories: ['older-story']
      })
    ];
    const data = buildNewsDataset(authors, entries, { stories });
    const pages = buildStoryPages(data.stories, data.articles);

    expect(
      pages.map((page) => ({
        id: page.story.id,
        articles: page.articles.map(({ id }) => id)
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "articles": [
            "2026/05/a-update",
            "2026/05/z-update",
            "2026/05/early",
          ],
          "id": "a-story",
        },
        {
          "articles": [
            "2026/05/a-update",
            "2026/05/z-update",
          ],
          "id": "z-story",
        },
        {
          "articles": [
            "2026/05/early",
            "2026/05/beginning",
          ],
          "id": "older-story",
        },
      ]
    `);
    expect(buildStoryPages(stories.toReversed(), data.articles.toReversed())).toEqual(pages);
    expect(stories.map(({ id }) => id)).toEqual(['z-story', 'older-story', 'a-story']);
  });

  it('rejects an empty story with its ID', () => {
    expect(() =>
      buildStoryPages([newsStory('empty-story')], [])
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: news story "empty-story" has no linked articles]`
    );
  });
});
