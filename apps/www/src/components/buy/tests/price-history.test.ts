import { render } from 'svelte/server';
import { expect, it } from 'vitest';

import { priceChart } from '../price-chart';
import PriceHistory from '../PriceHistory.svelte';

const observation = { on: '2026-12-17', price: 2500000 };

it('shows the only observation date without drawing a trend', () => {
  const { body } = render(PriceHistory, {
    props: { offer: { source: 'developer', status: 'available', history: [observation] } }
  });
  expect(body).toContain('17.12.2026');
  expect(body).not.toContain('<polyline');
});

it('keeps observations on the same day in order and at distinct positions even for equal prices', () => {
  const sameDay = [observation, { on: observation.on, price: 2600000 }, observation];
  expect(priceChart(sameDay)?.line).toBe('0,100 50,0 100,100');
  expect(priceChart([observation, observation])?.line).toBe('0,50 100,50');
});
