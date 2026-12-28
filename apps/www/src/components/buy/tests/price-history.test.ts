import { render } from 'svelte/server';
import { expect, it } from 'vitest';

import OfferHistory from '@/components/buy/offer/OfferHistory.svelte';
import { priceChart } from '@/components/buy/offer/price-chart';
import PriceHistory from '@/components/buy/offer/PriceHistory.svelte';

const observation = { on: '2026-12-17', price: 2500000 };

it('hides the entire price history until there are two observations', () => {
  const offer = { source: 'developer', status: 'available', price: observation.price } as const;
  const { body } = render(PriceHistory, {
    props: { offer: { ...offer, history: [observation] } }
  });
  expect(body).toMatch(/^(?:\s|<!--(?:(?!-->).)*-->)*$/s);
  const updated = render(PriceHistory, {
    props: {
      offer: { ...offer, history: [observation, observation] }
    }
  });
  expect(updated.body).toContain('<polyline');
});

it('keeps observations on the same day in order and at distinct positions even for equal prices', () => {
  const sameDay = [observation, { on: observation.on, price: 2600000 }, observation];
  expect(priceChart(sameDay)?.line).toBe('0,100 50,0 100,100');
  expect(priceChart([observation, observation])?.line).toBe('0,50 100,50');
});

it('uses the previous price for each step and the first price for the period', () => {
  const chart = priceChart([
    observation,
    { on: observation.on, price: 2_000_000 },
    { on: '2026-12-18', price: 2_250_000 },
    { on: '2026-12-19', price: 2_250_000 }
  ])!;
  expect({
    steps: chart.points.map(({ change }) => change?.replaceAll('\u00a0', '·')),
    total: chart.total.replaceAll('\u00a0', '·'),
    changed: chart.lastChangeOn,
    min: chart.min,
    max: chart.max
  }).toMatchInlineSnapshot(`
    {
      "changed": "2026-12-18",
      "max": 2500000,
      "min": 2000000,
      "steps": [
        undefined,
        "−500·000·₽ (−20·%)",
        "+250·000·₽ (+12,5·%)",
        "0·₽ (0·%)",
      ],
      "total": "−250·000·₽ (−10·%)",
    }
  `);
});

it('shows a single dated price on the offer page without a trend', () => {
  const { body } = render(OfferHistory, { props: { developer: [observation], privateSeries: [] } });
  expect(body).toMatch(/17\.12\.2026.*2\s500\s000\s₽/s);
  expect(body).not.toMatch(/<polyline|%/);
});

it('splits developer prices on each change of composition, including returns and unknown history', () => {
  const { body } = render(OfferHistory, {
    props: {
      developer: [
        observation,
        { ...observation, house: false },
        { ...observation, house: true },
        { ...observation, house: false }
      ],
      privateSeries: []
    }
  });
  expect(body).not.toMatch(/<polyline|%/);
  expect(body.match(/участок (?:с домом|без дома)/g)).toEqual([
    'участок без дома',
    'участок с домом',
    'участок без дома'
  ]);
});

it('keeps sources and same-day publications with different composition separate', () => {
  const { body } = render(OfferHistory, {
    props: {
      developer: [observation, { on: observation.on, price: 3_000_000 }],
      privateSeries: [
        {
          publishedOn: observation.on,
          house: true,
          observations: [{ on: observation.on, price: 4_000_000 }]
        },
        {
          publishedOn: observation.on,
          house: false,
          observations: [observation, { on: observation.on, price: 2_000_000 }]
        }
      ]
    }
  });
  expect(body.match(/<polyline/g)).toHaveLength(2);
  expect(body).toMatch(/<h3[^>]*>[^<]*№\s1[^<]*17\.12\.2026[^<]*с домом/);
  expect(body).toMatch(/<h3[^>]*>[^<]*№\s2[^<]*17\.12\.2026[^<]*без дома/);
  expect(body).toMatch(/4\s000\s000\s₽/);
  const tips = [...body.matchAll(/role="tooltip"[^>]*>(.*?)<\/ui-tooltip>/gs)];
  expect(tips.map(([, tip]) => tip?.match(/[+−]\d+\s%/)?.[0].replaceAll('\u00a0', '·')))
    .toMatchInlineSnapshot(`
    [
      undefined,
      "+20·%",
      undefined,
      "−20·%",
    ]
  `);
});
