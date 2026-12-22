import { md, parseMarkdownFragment } from '@shelkovo/markdown';

import { parseTelegramEmbed, TELEGRAM_EMBED_LINK_LABEL } from './telegram-embeds';

type MarkdownNode = ReturnType<typeof parseMarkdownFragment>[number];
type MarkdownBlock = ReturnType<typeof md.listItem>['children'][number];
type ParagraphChild = ReturnType<typeof md.paragraph>['children'][number];

const literalParagraph = (text: string) => {
  // The document serializer recognizes a one-text-node [TOC] paragraph.
  if (text.trim() === '[TOC]') {
    return md.paragraph([md.text(text.slice(0, -1)), md.text(text.slice(-1))]);
  }

  const lines = text.split('\n');
  return md.paragraph(
    lines.flatMap<ParagraphChild>((line, index) => {
      if (index === 0) {
        return [md.text(line)];
      }
      // A hard break followed by the paragraph boundary would print a literal backslash.
      return [{ type: 'break' }, md.text(index === lines.length - 1 ? line || ' ' : line)];
    })
  );
};

/** Render Telegram code nodes as ordinary Markdown text without touching the source body. */
export const transformTelegramEmbeds = (
  nodes: readonly MarkdownNode[],
  source: string
): readonly MarkdownNode[] => {
  const transformBlock = (node: MarkdownBlock): MarkdownBlock[] => {
    switch (node.type) {
      case 'code': {
        const embed = parseTelegramEmbed(node, source);
        if (!embed) {
          return [node];
        }
        const text = embed.text.replace(/\r\n?/gu, '\n');
        // A single blank line separates paragraphs; longer runs keep each break.
        const paragraphs = text.trim() ? text.split(/(?<=[^\n])\n\n(?=[^\n])/u) : [];
        return [
          ...paragraphs.map(literalParagraph),
          md.paragraph([md.link(embed.url, TELEGRAM_EMBED_LINK_LABEL)])
        ];
      }
      case 'blockquote':
        return [{ ...node, children: node.children.flatMap(transformBlock) }];
      case 'list':
        return [
          {
            ...node,
            children: node.children.map((item) => ({
              ...item,
              children: item.children.flatMap(transformBlock)
            }))
          }
        ];
      default:
        return [node];
    }
  };

  return nodes.flatMap<MarkdownNode>((node) => {
    if (node.type === 'footnoteDefinition') {
      return [{ ...node, children: node.children.flatMap(transformBlock) }];
    }
    if (node.type === 'code' || node.type === 'blockquote' || node.type === 'list') {
      return transformBlock(node);
    }
    return [node];
  });
};

export const parseTelegramCompanionFragment = (
  markdown: string,
  source: string
): readonly MarkdownNode[] => transformTelegramEmbeds(parseMarkdownFragment(markdown), source);
