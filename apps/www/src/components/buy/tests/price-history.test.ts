import { render } from 'svelte/server';
import { expect, it } from 'vitest';

import { priceChart } from '../price-chart';
import PriceHistory from '../PriceHistory.svelte';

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
