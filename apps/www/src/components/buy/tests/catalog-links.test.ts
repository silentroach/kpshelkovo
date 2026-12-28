import { render } from 'svelte/server';
import { expect, it } from 'vitest';

import Catalog from '@/components/buy/catalog/Catalog.svelte';
import type { BuySummary } from '@/components/buy/data/types';

const row: BuySummary = {
  parcel: {
    code: 'SHR-L43',
    aliases: ['SHR-L44'],
    part: 'shr',
    features: [],
    cadastralNumbers: []
  },
  offer: {
    source: 'private',
    url: 'https://example.org/ad',
    publishedOn: '2026-01-01',
    price: 5000000
  },
  scheme: {
    rings: [
      [
        [0, 0],
        [10, 0],
        [0, 10],
        [0, 0]
      ]
    ],
    neighborCount: 0,
    sharedBoundaryM: 0,
    soldCount: 0
  },
  checkpoints: {}
};

it.each([undefined, 'shr'] as const)(
  'links the canonical offer and the private ad before hydration (%s)',
  (part) => {
    const { body } = render(Catalog, { props: { rows: [row], part } });
    expect(body).toContain('href="/buy/river/l43/"');
    expect(body).toContain('href="https://example.org/ad"');
  }
);
