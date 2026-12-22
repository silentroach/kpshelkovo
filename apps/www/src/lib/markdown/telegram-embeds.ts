import { md, type parseMarkdownFragment } from '@shelkovo/markdown';
import { z } from 'zod';

type CodeNode = Extract<ReturnType<typeof parseMarkdownFragment>[number], { type: 'code' }>;

const telegramUrl = z.url();
const PUBLIC_POST = /^https:\/\/t\.me\/([a-z]\w*)(?:\/[1-9]\d*)?\/([1-9]\d*)\/?(?:[?#][^\s\\]*)?$/i;

export const TELEGRAM_EMBED_LINK_LABEL = 'Сообщение в Telegram';

export const parseTelegramEmbed = (
  node: CodeNode,
  source: string
): { readonly url: string; readonly post: string; readonly text: string } | undefined => {
  if (node.lang !== 'telegram') {
    return;
  }

  const url = node.meta?.trim() ?? '';
  const valid = telegramUrl.safeParse(url);
  const [, username, message] = valid.success ? (PUBLIC_POST.exec(url) ?? []) : [];
  if (!username || !message || /^[cs]$/i.test(username)) {
    const point = node.position?.start;
    throw new Error(
      `${source}:${point?.line ?? 1}:${point?.column ?? 1}: telegram: expected a public Telegram message URL, got ${JSON.stringify(url)}`
    );
  }

  return { url, post: `${username}/${message}`, text: node.value };
};

export const renderTelegramEmbedNode = (node: CodeNode, source: string) => {
  const embed = parseTelegramEmbed(node, source);
  if (!embed) {
    return;
  }

  const fallbackText = embed.text.trim() ? [embed.text] : [];
  const container = md.paragraph('');
  container.data = {
    hName: 'div',
    hProperties: { className: 'telegram-embed' },
    hChildren: [
      {
        type: 'element',
        tagName: 'div',
        properties: { className: 'telegram-embed__widget', dataPagefindIgnore: 'all' },
        children: [
          {
            type: 'element',
            tagName: 'blockquote',
            properties: {
              className: 'telegram-post',
              dataTelegramPost: embed.post,
              dataWidth: '100%',
              dataUserpic: 'true',
              dataDark: '0'
            },
            children: []
          }
        ]
      },
      {
        type: 'element',
        tagName: 'div',
        properties: { className: 'telegram-embed__fallback' },
        children: [
          ...fallbackText.map((value) => ({
            type: 'element' as const,
            tagName: 'pre',
            properties: {},
            children: [{ type: 'text' as const, value }]
          })),
          {
            type: 'element',
            tagName: 'a',
            properties: { href: embed.url, dataPagefindIgnore: 'all' },
            children: [{ type: 'text', value: TELEGRAM_EMBED_LINK_LABEL }]
          }
        ]
      }
    ]
  };
  return container;
};
