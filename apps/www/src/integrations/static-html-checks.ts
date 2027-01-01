import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  classifyInternalLink,
  extractAnchorHrefs,
  findImagesWithoutAlt
} from '@jdevalk/astro-seo-graph/integration';
import { pagePath } from '@shelkovo/url';
import type { AstroIntegration } from 'astro';

import { isServicePage } from '../lib/service-page';

const publicPath = (file: string): string => {
  const path = `/${file}`;
  if (!path.endsWith('/index.html')) {
    return path;
  }

  const directory = path.slice(0, -'index.html'.length);
  const page = pagePath(directory);
  return isServicePage(page) ? directory : page;
};

export const checkStaticHtml = async (
  dir: string,
  site: string,
  warn: (message: string) => void
): Promise<number> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'));
  const targets = new Set(files.map(publicPath));
  const pages = files.filter((file) => file.endsWith('.html'));

  for (const file of pages) {
    const html = await readFile(join(dir, file), 'utf8');
    for (const href of extractAnchorHrefs(html)) {
      const link = classifyInternalLink(href, targets, site);
      if (link.status === 'not-found') {
        warn(`Internal links: ${file} links to "${href}" which isn't in the build (404).`);
      } else if (link.status === 'trailing-slash') {
        warn(
          `Internal links: ${file} links to "${href}" but the public path is "${link.suggested}".`
        );
      }
    }
    for (const src of findImagesWithoutAlt(html)) {
      warn(`Image alt validation: ${file} has an image without alt: ${src}.`);
    }
  }
  return pages.length;
};

export const staticHtmlChecks = (site: string): AstroIntegration => ({
  name: 'static-html-checks',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const count = await checkStaticHtml(fileURLToPath(dir), site, (message) =>
        logger.warn(message)
      );
      logger.info(`Internal links and image alt: ${count} pages checked.`);
    }
  }
});
