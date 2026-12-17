import { expect, it } from 'vitest';

import { build } from '@/lib/llms';
import { shouldIncludeSitemapPage } from '@/lib/sitemap';

it('links to the indexable HTML catalog from the root guide', () => {
  const url = 'https://kpshelkovo.online/buy/';
  expect(build()).toContain(`](${url})`);
  expect(shouldIncludeSitemapPage(url)).toBe(true);
});
