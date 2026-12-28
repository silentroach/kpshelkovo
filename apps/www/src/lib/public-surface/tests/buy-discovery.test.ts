import { expect, it } from 'vitest';

import { build } from '@/lib/llms';
import { publicSurfaceRegistry } from '@/lib/public-surface';
import { shouldIncludeSitemapPage } from '@/lib/sitemap';

it('links to the indexable HTML catalog from the root guide', () => {
  const url = 'https://kpshelkovo.online/buy/';
  expect(build()).toContain(`](${url})`);
  expect(shouldIncludeSitemapPage(url)).toBe(true);
});

it('keeps the interactive map and places discoverable without indexing parcel cards', () => {
  expect(
    ['/map/', '/map/beach/', '/map/river/l43/', '/map/river/l44/index.html'].filter(
      shouldIncludeSitemapPage
    )
  ).toEqual(['/map/', '/map/beach/']);
});

it('includes generated offers but skips previews in the sitemap shared with IndexNow', () => {
  const urls = ['/buy/river/l43/', '/buy/river/l43/og.png'];
  expect(urls.filter(shouldIncludeSitemapPage)).toEqual(['/buy/river/l43/']);
  expect(
    publicSurfaceRegistry
      .surfacesByOwner('buy')
      .flatMap(({ routePattern }) =>
        routePattern ? [routePattern.replace(':area', 'river').replace(':number', 'l43')] : []
      )
  ).toEqual(['/buy/river/l43/', '/buy/river/l43/og.png']);
});
