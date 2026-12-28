import { fireEvent, render } from '@testing-library/svelte';
import { expect, it } from 'vitest';

import Catalog from '@/components/buy/catalog/Catalog.svelte';

it('keeps an invalid unit price visible as an error instead of a chip when collapsed', async () => {
  const view = render(Catalog, { props: { rows: [] } });
  const toggle = await view.findByRole('button', { name: /Ещё фильтры/ });
  await fireEvent.click(toggle);
  const input = view.getByRole('textbox', { name: /Цена сотки/ });
  await fireEvent.input(input, { target: { value: 'abc' } });
  const error = document.getElementById(input.getAttribute('aria-describedby') ?? '');
  expect(error?.hidden).toBe(false);
  await fireEvent.click(toggle);
  expect(view.queryByRole('button', { name: /abc/ })).toBeNull();
  expect(
    document.getElementById(toggle.getAttribute('aria-describedby') ?? '')?.textContent
  ).toMatch(/Цена сотки/);
  await fireEvent.click(toggle);
  await fireEvent.input(input, { target: { value: '399,9' } });
  await fireEvent.click(toggle);
  expect(toggle.hasAttribute('aria-describedby')).toBe(false);
  expect(view.getByRole('button', { name: /399,9/ })).toBeDefined();
});
