import { parseMarkdownFragment, resolveMarkdownResourceReferences } from '@shelkovo/markdown';
import { getImage, inferRemoteSize } from 'astro:assets';

import type { ArticleImagePreview } from './render.types';

const isArticleImage = (src: string): boolean => {
  const url = URL.parse(src);
  return (
    !!url &&
    url.origin === 'https://media.kpshelkovo.online' &&
    !url.username &&
    !url.password &&
    /^\/(?:kb|news|reviews|ukogo|people)\//u.test(url.pathname) &&
    /\.(?:png|jpe?g)$/iu.test(url.pathname)
  );
};

const preparePreview = async (
  src: string,
  source: string,
  sizes: string
): Promise<ArticleImagePreview> => {
  try {
    const { width, height } = await inferRemoteSize(src);
    const widths = [...new Set([400, 800, 1200, 1600].map((size) => Math.min(size, width)))];
    const fallbackWidth = Math.min(width, 800);
    const image = await getImage({
      src,
      width: fallbackWidth,
      height: Math.max(1, Math.round((height * fallbackWidth) / width)),
      widths,
      format: 'webp',
      quality: 82
    });
    return { src: image.src, srcSet: image.srcSet.attribute, width, height, sizes };
  } catch (cause) {
    throw new Error(`Cannot prepare image for ${source}: ${src}`, { cause });
  }
};

export const prepareArticleImages = async (
  markdown: string,
  source: string,
  sizes: string
): Promise<ReadonlyMap<string, ArticleImagePreview> | undefined> => {
  if (!markdown.includes('![')) {
    return;
  }
  const urls = new Set<string>();
  const collect = (node: ReturnType<typeof parseMarkdownFragment>[number]): void => {
    if (node.type === 'image' && isArticleImage(node.url)) {
      urls.add(node.url);
    }
    if ('children' in node) {
      node.children.forEach(collect);
    }
  };
  resolveMarkdownResourceReferences(parseMarkdownFragment(markdown)).forEach(collect);
  if (!urls.size) {
    return;
  }
  return new Map(
    await Promise.all(
      Array.from(urls, async (url) => [url, await preparePreview(url, source, sizes)] as const)
    )
  );
};
