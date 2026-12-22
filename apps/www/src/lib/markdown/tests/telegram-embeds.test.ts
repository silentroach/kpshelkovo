import { parseMarkdownFragment } from '@shelkovo/markdown';
import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';

import { preprocessSiteMarkdown, preprocessSiteMarkdownContent, renderMarkdown } from '../render';
import { parseTelegramEmbed } from '../telegram-embeds';

const ordinaryUrl = 'https://t.me/example/123';
const topicUrl = 'https://t.me/example/42/456?single&x=1#reply';
const telegramFence = (url: string, text = ''): string =>
  ['```telegram ' + url, text, '```'].join('\n');

describe('Telegram Markdown embeds', () => {
  it('derives widget IDs locally and preserves each original URL', () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      const embeds = [ordinaryUrl, topicUrl].map((url) => {
        const [node] = parseMarkdownFragment(telegramFence(url, 'Локальный текст'));
        if (node?.type !== 'code') {
          throw new Error('Expected a Markdown code block');
        }
        return parseTelegramEmbed(node, 'article.md');
      });
      expect(embeds).toMatchInlineSnapshot(`
        [
          {
            "post": "example/123",
            "text": "Локальный текст",
            "url": "https://t.me/example/123",
          },
          {
            "post": "example/456",
            "text": "Локальный текст",
            "url": "https://t.me/example/42/456?single&x=1#reply",
          },
        ]
      `);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });

  it.each([
    '',
    'https://t.me/example',
    'https://t.me/c/42/456',
    'https://t.me/example/0',
    'https://t.me/example/02/abc',
    'https://t.me@example.org/example/456',
    'https://t.me/example/456 another-token',
    'https://t.me/a/../example/456'
  ])('reports an invalid URL (%s) with the source location', (url) => {
    expect(() =>
      renderMarkdown(`Введение.\n\n${telegramFence(url)}`, {
        mentions: { context: 'article.md', registry: new Map() }
      })
    ).toThrow('article.md:3:1: telegram: expected a public Telegram message URL');
  });

  it('renders independent, adjacent widgets and keeps each fallback in place', () => {
    const { document } = new Window();
    document.body.innerHTML = renderMarkdown(
      `${telegramFence(ordinaryUrl)}\n${telegramFence(topicUrl, 'Текст поста')}`
    );

    expect(
      Array.from(document.querySelectorAll('.telegram-embed'), (embed) => {
        const widget = embed.querySelector(':scope > .telegram-embed__widget');
        const post = widget?.querySelector('blockquote.telegram-post');
        const fallback = widget?.nextElementSibling;
        const link = fallback?.querySelector('a');
        return {
          post: post?.getAttribute('data-telegram-post'),
          width: post?.getAttribute('data-width'),
          userpic: post?.getAttribute('data-userpic'),
          dark: post?.getAttribute('data-dark'),
          widgetIgnore: widget?.hasAttribute('data-pagefind-ignore'),
          text: fallback?.querySelector('pre')?.textContent,
          textIgnore: fallback?.hasAttribute('data-pagefind-ignore'),
          href: link?.getAttribute('href'),
          linkIgnore: link?.hasAttribute('data-pagefind-ignore')
        };
      })
    ).toMatchInlineSnapshot(`
      [
        {
          "dark": "0",
          "href": "https://t.me/example/123",
          "linkIgnore": true,
          "post": "example/123",
          "text": undefined,
          "textIgnore": false,
          "userpic": "true",
          "widgetIgnore": true,
          "width": "100%",
        },
        {
          "dark": "0",
          "href": "https://t.me/example/42/456?single&x=1#reply",
          "linkIgnore": true,
          "post": "example/456",
          "text": "Текст поста",
          "textIgnore": false,
          "userpic": "true",
          "widgetIgnore": true,
          "width": "100%",
        },
      ]
    `);
  });

  it.each([
    { prefix: '> ', opening: '', selector: 'blockquote > .telegram-embed' },
    { prefix: '  ', opening: '- Вложение\n\n', selector: 'li > .telegram-embed' }
  ])('keeps literal text inside $selector', ({ prefix, opening, selector }) => {
    const text = '\n- 1. **текст** @unknown\n\n<tag> & "кавычки"\n```change inline\n:::adaptive';
    const fence = ['~~~~telegram ' + ordinaryUrl, text, '~~~~'].join('\n');
    const markdown =
      opening +
      fence
        .split('\n')
        .map((line) => prefix + line)
        .join('\n');
    const options = { mentions: { context: 'article.md', registry: new Map() }, adaptive: true };
    expect(preprocessSiteMarkdown(markdown, options)).toMatchObject({ markdown, mentions: [] });

    const { document } = new Window();
    document.body.innerHTML = renderMarkdown(markdown, options);
    expect(document.querySelector(`${selector} pre`)?.textContent).toBe(text);
  });

  it('preserves the end of a text body when the Markdown fence ends at EOF', () => {
    const markdown = `\`\`\`telegram ${ordinaryUrl}\r\nText  \r\n\r\n`;
    const prepared = preprocessSiteMarkdownContent(markdown, 'article.md', new Map());
    expect(prepared.markdown).toBe(markdown);
  });

  it('leaves normal links and examples in code alone', () => {
    const example = telegramFence('not-a-url', '```change block\n@unknown');
    const markdown = `[Источник](${ordinaryUrl})\n\n\`\` \`\`\`telegram not-a-url \`\`\n\n\`\`\`\`md\n${example}\n\`\`\`\``;
    const { document } = new Window();
    document.body.innerHTML = renderMarkdown(markdown, {
      mentions: { context: 'article.md', registry: new Map() }
    });

    expect(document.querySelector('.telegram-embed')).toBeNull();
    expect(document.querySelector('a:has(.ui-markdown-telegram-icon)')?.getAttribute('href')).toBe(
      ordinaryUrl
    );
    expect(Array.from(document.querySelectorAll('code'), (node) => node.textContent)).toEqual([
      '```telegram not-a-url',
      `${example}\n`
    ]);
  });
});
