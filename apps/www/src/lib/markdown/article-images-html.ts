import type { MarkdownAstTransform, parseMarkdownFragment } from '@shelkovo/markdown';

import type { ArticleImagePreview } from './render.types';

type Node = ReturnType<typeof parseMarkdownFragment>[number];

export const applyArticleImages = (
  document: Parameters<MarkdownAstTransform>[0],
  previews: ReadonlyMap<string, ArticleImagePreview>
): void => {
  let textLength = 0;
  let first = true;
  const visit = (nodes: Node[], block: number, linked: boolean): void => {
    nodes.forEach((node, index) => {
      if ('children' in node) {
        visit(node.children, block, linked || node.type === 'link');
      } else if ('value' in node) {
        textLength += node.value.length;
      } else if (node.type === 'image') {
        const preview = previews.get(node.url);
        if (!preview) {
          return;
        }
        const early = first && block < 3 && textLength <= 600;
        first = false;
        const original = node.url;
        node.url = preview.src;
        node.data ??= {};
        node.data.hProperties = {
          ...node.data.hProperties,
          width: preview.width,
          height: preview.height,
          srcSet: preview.srcSet,
          sizes: preview.sizes,
          loading: early ? 'eager' : 'lazy'
        };
        if (!linked) {
          nodes[index] = { type: 'link', url: original, children: [node] };
        }
      }
    });
  };
  document.children.forEach((node, index) => {
    if ('children' in node) {
      visit(node.children, index, false);
    }
  });
};
