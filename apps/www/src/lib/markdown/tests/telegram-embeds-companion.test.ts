import { createMarkdownDocument, serializeMarkdownDocument } from '@shelkovo/markdown';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';

import { buildNewsArticleMarkdown } from '@/lib/news/markdown';
import { toNewsPublicPayload } from '@/lib/news/public-dto';
import type { NewsArticle } from '@/lib/news/types';

import { parseTelegramCompanionFragment } from '../telegram-embeds-companion';

const threadUrl = 'https://t.me/example/123/456';
const fenced = (url: string, text = ''): string => `\`\`\`telegram ${url}\n${text}\n\`\`\``;
const companion = (markdown: string): string =>
  serializeMarkdownDocument(
    createMarkdownDocument({ children: parseTelegramCompanionFragment(markdown, 'fixture.md') })
  );

describe('Telegram Markdown companion', () => {
  it('publishes ordinary text with line breaks, paragraphs and only the authored source link', () => {
    const text =
      '**Текст** @unknown <em> https://example.org\n- Вторая строка\n\n\nКонец.\n\n[TOC]';
    const output = companion(`${fenced(threadUrl, text)}\n\n## Раздел`);
    const body = unified().use(remarkParse).parse(output).children;
    const contents = body.map((node) =>
      node.type === 'paragraph'
        ? node.children.map((child) => (child.type === 'text' ? child.value : child.type))
        : node.type
    );

    expect(output).toContain('https\\://example.org');
    expect(output).toContain(`[Сообщение в Telegram](${threadUrl})`);
    expect(contents).toMatchInlineSnapshot(`
      [
        [
          "**Текст** @unknown <em> https://example.org",
          "break",
          "- Вторая строка",
          "break",
          "break",
          "break",
          "Конец.",
        ],
        [
          "[TOC]",
        ],
        [
          "link",
        ],
        "heading",
      ]
    `);
  });

  it('keeps link-only posts in nested containers and leaves code examples fenced', () => {
    const nested = `- Цитата\n\n${fenced(threadUrl)
      .split('\n')
      .map((line) => `  > ${line}`)
      .join('\n')}`;
    const example = `\`\`\`\`markdown\n${fenced(threadUrl)}\n\`\`\`\``;

    expect(companion(`${nested}\n\n${example}`)).toMatchInlineSnapshot(`
      "- Цитата

        > [Сообщение в Telegram](https://t.me/example/123/456)

      \`\`\`\`markdown
      \`\`\`telegram https://t.me/example/123/456

      \`\`\`
      \`\`\`\`
      "
    `);
  });

  it('transforms the news companion while publishing the original body in the JSON feed', () => {
    const original = fenced(threadUrl, 'Текст новости.');
    const article: NewsArticle = {
      id: '2026/12/example',
      title: 'Новость',
      author: { id: 'editor', name: 'Редакция', kind: 'editorial' },
      year: 2026,
      month: 12,
      day: 4,
      entry: 'example',
      url: '/news/2026/12/example/',
      markdownUrl: '/news/2026/12/example/index.md',
      canonical: 'https://kpshelkovo.online/news/2026/12/example/',
      publishedAt: new Date('2026-12-04T00:00:00Z'),
      publishedIso: '2026-12-04',
      appliesToAllAreas: true,
      areas: [],
      tags: [],
      pinned: false,
      photos: [],
      attachments: [],
      events: [],
      stories: [],
      summary: 'Описание новости.',
      body: original,
      mentions: []
    };

    const markdown = buildNewsArticleMarkdown(article);
    const payload = toNewsPublicPayload({
      articles: [article],
      stories: [],
      home: { pinned: [], latest: [] },
      archives: { years: [], byYear: new Map(), byMonth: new Map() },
      tags: [],
      byId: new Map([[article.id, article]]),
      byTag: new Map()
    });

    expect(markdown).toContain(`Текст новости.\n\n[Сообщение в Telegram](${threadUrl})`);
    expect(markdown).not.toContain('```telegram');
    expect(payload.articles[0]?.body_markdown).toBe(original);

    const example = buildNewsArticleMarkdown({ ...article, body: '    ```telegram not-a-url' });
    expect(example).toContain('```telegram not-a-url');
  });
});
