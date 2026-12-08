import { parseMarkdownFragment } from '@shelkovo/markdown';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import { NEWS_LATEST_LIMIT } from '@/lib/news/config';
import { buildNewsDataset } from '@/lib/news/load';
import { newsArticleEntry, newsArchiveSummaryEntries } from '@/lib/news/load.test-helper';
import { buildNewsArticleMarkdown } from '@/lib/news/markdown';
import { absoluteUrl } from '@/lib/site';

import { buildStoryPages } from '../chronology';
import { buildStoriesMarkdown, buildStoryMarkdown } from '../markdown';
import type { NewsStory } from '../types';

const story: NewsStory = {
  id: 'water',
  title: 'Вода [Форест]',
  summary: 'Проверка воды и подключение нового источника.',
  status: 'ongoing',
  asOf: '2024-06-10',
  body: 'Сводку **уточнил** [Житель](/people/resident/).\n\n[Протокол](https://example.com/report).',
  url: '/stories/water/',
  markdownUrl: '/stories/water/index.md'
};

const completed: NewsStory = {
  ...story,
  id: 'meeting',
  title: 'Встреча',
  status: 'completed',
  url: '/stories/meeting/',
  markdownUrl: '/stories/meeting/index.md'
};

const entries = Array.from({ length: NEWS_LATEST_LIMIT + 2 }, (_, index) =>
  newsArticleEntry({
    id: `2024/05/update-${index}`,
    title: `Новость ${index}`,
    summary: `Описание этапа ${index}.`,
    date: `${String(index + 1).padStart(2, '0')}.05.2024 12:00`,
    body: 'Исходный текст новости.',
    pinned: index === 0,
    stories: index === 0 ? [story.id, completed.id] : [story.id]
  })
);
const data = buildNewsDataset(
  [{ id: 'ig', data: { name: 'Редакция', kind: 'editorial' } }],
  entries,
  newsArchiveSummaryEntries(entries),
  { stories: [completed, story] }
);
const pages = buildStoryPages(data.stories, data.articles);
const page = pages.find((item) => item.story.id === story.id);
if (!page) throw new Error('test story page missing');

describe('story Markdown companions', () => {
  it('preserves metadata, editorial body and the complete shared chronology', () => {
    const markdown = buildStoryMarkdown(page);
    const frontmatter = z
      .object({
        id: z.string(),
        status: z.string(),
        asOf: z.iso.date(),
        url: z.url(),
        markdownUrl: z.url()
      })
      .parse(parse(markdown.slice(4, markdown.indexOf('\n---', 4))));
    expect(frontmatter).toMatchInlineSnapshot(`
      {
        "asOf": "2024-06-10",
        "id": "water",
        "markdownUrl": "https://kpshelkovo.online/stories/water/index.md",
        "status": "ongoing",
        "url": "https://kpshelkovo.online/stories/water/",
      }
    `);
    expect(markdown).toContain(story.body);
    const lists = parseMarkdownFragment(markdown).filter((node) => node.type === 'list');
    const articleLinks = lists
      .flatMap((list) => list.children)
      .flatMap((item) => item.children)
      .flatMap((node) => (node.type === 'paragraph' ? node.children : []))
      .filter((node) => node.type === 'link')
      .filter((node) => node.url.includes('/news/2024/05/'));
    expect(articleLinks.map((link) => link.url)).toEqual(
      page.articles.map((article) => absoluteUrl(article.markdownUrl))
    );
    expect(articleLinks).toHaveLength(NEWS_LATEST_LIMIT + 2);
    for (const article of page.articles) {
      expect(markdown).toContain(article.summary);
      expect(markdown).toContain(`мая 2024, ${article.time}`);
    }
    expect(markdown).toContain(`(${absoluteUrl('/stories/index.md')})`);
    expect(markdown).toContain(`(${absoluteUrl('/news/index.md')})`);
    expect(markdown).not.toMatch(/apps\/www|src\/data|@resident/u);
  });

  it('lists every story in the shared order with status and Markdown navigation', () => {
    const markdown = buildStoriesMarkdown(pages);
    const links = parseMarkdownFragment(markdown)
      .filter((node) => node.type === 'list')
      .flatMap((node) => node.children)
      .flatMap((node) => node.children)
      .flatMap((node) => (node.type === 'paragraph' ? node.children : []))
      .filter((node) => node.type === 'link');
    expect(links.map((link) => link.url)).toEqual(
      pages.map((item) => absoluteUrl(item.story.markdownUrl))
    );
    expect(markdown).toContain('Продолжается');
    expect(markdown).toContain('Завершена');
    expect(markdown).toContain('12 мая 2024');
    expect(markdown).not.toMatch(/apps\/www|src\/data/u);
  });

  it('links all article stories with current status without replacing its original body', () => {
    const article = data.byId.get('2024/05/update-0');
    if (!article) throw new Error('test article missing');
    const markdown = buildNewsArticleMarkdown(article);
    const links = parseMarkdownFragment(markdown)
      .filter((node) => node.type === 'list')
      .flatMap((node) => node.children)
      .flatMap((node) => node.children)
      .flatMap((node) => (node.type === 'paragraph' ? node.children : []))
      .filter((node) => node.type === 'link');
    expect(links.map((link) => link.url)).toEqual(
      article.stories.map((ref) => absoluteUrl(ref.markdownUrl))
    );
    expect(markdown).toContain('Продолжается');
    expect(markdown).toContain('Завершена');
    expect(markdown).toContain(article.body);
    expect(buildNewsArticleMarkdown({ ...article, stories: [] })).not.toContain('/stories/');
  });
});
