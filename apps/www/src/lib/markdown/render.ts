import {
  parseMarkdownFragment,
  renderWithMetadata,
  type RenderedMarkdown
} from '@shelkovo/markdown';

import { normalizeEntityMentions } from '../mentions';
import type { EntityMentionSourceEntity, SiteMentionRegistry } from '../mentions';
import { transformAdaptive } from './adaptive';
import { applyArticleImages } from './article-images-html';
import { contentDiffFenceLanguage, renderContentDiffBlocks } from './content-diff';
import { transformContentEmphasis } from './content-emphasis';
import { transformEditorialMaps } from './editorial-maps-html';
import { renderFileLinks } from './file-links';
import { transformNavigatorLinks } from './navigator-links';
import type { PreprocessedSiteMarkdown, RenderSiteMarkdownOptions } from './render.types';
import { wrapMarkdownTables } from './tables-html';
import { parseTelegramEmbed, renderTelegramEmbedNode } from './telegram-embeds';
import { transformTelegramLinks } from './telegram-links';
import { transformTocDisclosure } from './toc-disclosure';

type MarkdownNode = ReturnType<typeof parseMarkdownFragment>[number];

const MARKDOWN_LINE_END = /\r\n?|\n/u;
const HYPHENATED_ORDERED_LIST_ITEM_LINE = /^([ \t]*)-\s+(\d+)([.)])(\s+)/;
const MARKDOWN_SECTION_BOUNDARY_LINE = /^[ \t]{0,3}(?:#{1,6}\s|[-*_]{3,}\s*$)/;
const TOP_LEVEL_ORDERED_LIST_ITEM_LINE = /^([ \t]{0,3})(\d+)\.(\s+)/;
const LEGAL_OUTLINE_LINE = /^([ \t]{0,3})(\d+(?:\.\d+)+)\.\s+/;
const UNORDERED_LIST_ITEM_LINE = /^[ \t]{0,3}[-+*]\s+/;

const continuesLegalOutline = (previous: string, candidate: string): boolean => {
  const previousSeparator = previous.lastIndexOf('.');
  const candidateSeparator = candidate.lastIndexOf('.');
  const previousParent = previous.slice(0, previousSeparator);
  const candidateParent = candidate.slice(0, candidateSeparator);
  const previousIndex = Number(previous.slice(previousSeparator + 1));
  const candidateIndex = Number(candidate.slice(candidateSeparator + 1));

  return (
    (candidateParent === previousParent && candidateIndex === previousIndex + 1) ||
    (candidateParent === previous && candidateIndex === 1)
  );
};

const protectedCodeRanges = (markdown: string, source: string) => {
  const lines = new Set<number>();
  let end = 0;
  const visit = (node: MarkdownNode): void => {
    if (node.type === 'code' || node.type === 'inlineCode') {
      if (node.type === 'code') {
        parseTelegramEmbed(node, source);
      }
      if (node.position) {
        end = node.position.end.offset ?? end;
        // Inline code can only protect the start of a line after its opening line.
        const start = node.position.start.line - (node.type === 'code' ? 1 : 0);
        for (let index = start; index < node.position.end.line; index += 1) {
          lines.add(index);
        }
      }
    } else if ('children' in node) {
      node.children.forEach(visit);
    }
  };
  parseMarkdownFragment(markdown).forEach(visit);
  return { lines, end };
};

const restoreLegalOutlineListBoundaries = (
  lines: readonly string[],
  codeLines: ReadonlySet<number>
): string[] => {
  let previousLegalOutline: string | undefined;
  let hasUnorderedList = false;

  return lines.map((line, index) => {
    if (codeLines.has(index) || MARKDOWN_SECTION_BOUNDARY_LINE.test(line)) {
      previousLegalOutline = undefined;
      hasUnorderedList = false;

      return line;
    }

    const legalOutline = LEGAL_OUTLINE_LINE.exec(line);

    if (legalOutline) {
      const indentation = legalOutline[1] ?? '';
      const marker = legalOutline[2] ?? '';
      const restoresBoundary =
        indentation.length > 0 &&
        hasUnorderedList &&
        !!previousLegalOutline &&
        continuesLegalOutline(previousLegalOutline, marker);

      if (indentation.length === 0 || restoresBoundary) {
        previousLegalOutline = marker;
        hasUnorderedList = false;
      }

      return restoresBoundary ? line.slice(indentation.length) : line;
    }

    if (UNORDERED_LIST_ITEM_LINE.test(line)) {
      hasUnorderedList = true;

      return line;
    }

    if (/^\S/.test(line)) {
      previousLegalOutline = undefined;
      hasUnorderedList = false;
    }

    return line;
  });
};

const normalizeHyphenatedOrderedListMarkdown = (
  lines: readonly string[],
  codeLines: ReadonlySet<number>
): string[] =>
  lines.map((line, index) =>
    codeLines.has(index) ? line : line.replace(HYPHENATED_ORDERED_LIST_ITEM_LINE, '$1$2$3$4')
  );

const hasMatchingLegalSubclause = (
  lines: readonly string[],
  codeLines: ReadonlySet<number>,
  startIndex: number,
  prefix: string
): boolean => {
  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (codeLines.has(index) || MARKDOWN_SECTION_BOUNDARY_LINE.test(line)) {
      return false;
    }

    if (TOP_LEVEL_ORDERED_LIST_ITEM_LINE.test(line)) {
      return false;
    }

    if (LEGAL_OUTLINE_LINE.exec(line)?.[2]?.split('.')[0] === prefix) {
      return true;
    }
  }

  return false;
};

const escapeLegalOutlineTopLevelMarkers = (
  lines: readonly string[],
  codeLines: ReadonlySet<number>
): string[] =>
  lines.map((line, index) => {
    if (codeLines.has(index)) {
      return line;
    }

    const topLevelMarker = TOP_LEVEL_ORDERED_LIST_ITEM_LINE.exec(line);

    return topLevelMarker &&
      hasMatchingLegalSubclause(lines, codeLines, index + 1, topLevelMarker[2] ?? '')
      ? line.replace(TOP_LEVEL_ORDERED_LIST_ITEM_LINE, '$1$2\\.$3')
      : line;
  });

const markdownSource = (options?: RenderSiteMarkdownOptions): string =>
  options?.mentions?.context ?? options?.editorialMapSource ?? options?.idPrefix ?? 'site markdown';

const transformSiteCodeBlocks = (
  nodes: MarkdownNode[],
  source: string,
  lines: readonly string[]
): void => {
  for (const [index, node] of nodes.entries()) {
    if (node.type === 'code') {
      const embed = renderTelegramEmbedNode(node, source);
      if (embed) {
        nodes[index] = embed;
      } else if (node.lang === 'change' && node.position) {
        node.lang = contentDiffFenceLanguage(lines[node.position.start.line - 1] ?? '');
      }
    } else if ('children' in node) {
      transformSiteCodeBlocks(node.children, source, lines);
    }
  }
};

export type {
  PreprocessedSiteMarkdown,
  PreprocessedSiteMarkdownBody,
  RenderEntityMentionsOptions,
  RenderSiteMarkdownOptions
} from './render.types';

const preprocessMarkdown = (
  markdown: string,
  trimEnd: boolean,
  options?: RenderSiteMarkdownOptions
): PreprocessedSiteMarkdown => {
  const { lines: codeLines, end } = protectedCodeRanges(markdown, markdownSource(options));
  // An unclosed fence can own whitespace at EOF.
  const input = trimEnd ? markdown.slice(0, Math.max(markdown.trimEnd().length, end)) : markdown;
  const lines = input.split(MARKDOWN_LINE_END);
  const endings = input.match(/\r\n?|\n/gu) ?? [];
  const normalizedMarkdown = escapeLegalOutlineTopLevelMarkers(
    normalizeHyphenatedOrderedListMarkdown(
      restoreLegalOutlineListBoundaries(lines, codeLines),
      codeLines
    ),
    codeLines
  )
    .map((line, index) => line + (endings[index] ?? ''))
    .join('');

  if (!options?.mentions) {
    return {
      markdown: normalizedMarkdown,
      mentions: []
    };
  }

  return normalizeEntityMentions({
    markdown: normalizedMarkdown,
    context: options.mentions.context,
    registry: options.mentions.registry,
    sourceEntity: options.mentions.sourceEntity
  });
};

export const preprocessSiteMarkdown = (
  markdown: string,
  options?: RenderSiteMarkdownOptions
): PreprocessedSiteMarkdown => preprocessMarkdown(markdown, false, options);

export const preprocessSiteMarkdownContent = (
  markdown: string,
  context: string,
  registry: SiteMentionRegistry,
  sourceEntity?: EntityMentionSourceEntity
): PreprocessedSiteMarkdown => {
  return markdown.trim().length > 0
    ? preprocessMarkdown(markdown, true, {
        mentions: {
          context,
          registry,
          sourceEntity
        }
      })
    : {
        markdown: '',
        mentions: []
      };
};

export const renderMarkdownWithMetadata = (
  markdown: string,
  options?: RenderSiteMarkdownOptions
): RenderedMarkdown => {
  const preprocessed = preprocessSiteMarkdown(markdown, options).markdown;
  const rendered = renderWithMetadata(preprocessed, {
    eagerImages: options?.eagerImages,
    allowTables: options?.allowTables,
    reservedIds: options?.reservedIds,
    idPrefix: options?.idPrefix,
    transform: (document, reserveId) => {
      if (options?.tocDisclosure) {
        transformTocDisclosure(document.children);
      }
      transformContentEmphasis(document.children, 'html');
      if (options?.adaptive) {
        document.children = transformAdaptive(
          document.children,
          'html',
          options.mentions?.context ?? options.editorialMapSource
        );
      }
      transformSiteCodeBlocks(
        document.children,
        markdownSource(options),
        preprocessed.split(MARKDOWN_LINE_END)
      );
      transformTelegramLinks(document, reserveId);
      transformNavigatorLinks(document, reserveId);
      if (options?.articleImages) {
        applyArticleImages(document, options.articleImages);
      }
      if (options?.allowTables) {
        wrapMarkdownTables(document);
      }
      if (options?.editorialMaps) {
        transformEditorialMaps(
          options.editorialMapSource ?? options.mentions?.context ?? 'site markdown',
          options.editorialMapResolver
        )(document, reserveId);
      }
    }
  });

  return {
    html: renderFileLinks(renderContentDiffBlocks(rendered.html)),
    localIds: rendered.localIds
  };
};

export const renderMarkdown = (markdown: string, options?: RenderSiteMarkdownOptions): string =>
  renderMarkdownWithMetadata(markdown, options).html;
