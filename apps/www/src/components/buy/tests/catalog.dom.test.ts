import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';

import Catalog from '../Catalog.svelte';
import type { BuySummary } from '../types';

const codes = ['SHR-A1', 'SHR-A2', 'SHR-A3'];
const rows: readonly BuySummary[] = codes.map((code) => ({
  parcel: { code, aliases: [], part: 'shr', features: [], cadastralNumbers: [], areaM2: 1000 },
  offer: { source: 'developer', status: 'available', price: 4_000_000 },
  unitPrice: 400_000,
  comparison: {
    codes: codes.filter((item) => item !== code),
    median: 400_000,
    difference: 0,
    percent: 0
  },
  checkpoints: { open: undefined, closed: undefined },
  scheme: {
    rings: [
      [
        [0, 0],
        [40, 0],
        [40, 25],
        [0, 25],
        [0, 0]
      ]
    ],
    sharedBoundaryM: 0,
    soldCount: 0,
    neighborCount: 0
  }
}));

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.clear();
});

it('keeps the shared selection on reload after closing the dialog without replacing local lists', async () => {
  localStorage.setItem('buy.favorites', 'SHR-A3');
  localStorage.setItem('buy.compared', 'SHR-A2,SHR-A3');
  history.replaceState(null, '', '/buy/?compare=SHR-A1,SHR-A2');
  const first = render(Catalog, { props: { rows } });
  const dialog = await first.findByRole('dialog');
  if (!(dialog instanceof HTMLDialogElement)) throw new Error('Expected comparison dialog');
  dialog.close();
  await waitFor(() => expect(dialog.querySelector('table')).toBeNull());
  first.unmount();
  const next = render(Catalog, { props: { rows } });
  const restored = await next.findByRole('dialog');
  expect({
    selected: [...restored.querySelectorAll('a[href^="/map/"]')].map((a) => a.getAttribute('href')),
    compared: localStorage.getItem('buy.compared'),
    favorites: localStorage.getItem('buy.favorites')
  }).toMatchInlineSnapshot(`
    {
      "compared": "SHR-A2,SHR-A3",
      "favorites": "SHR-A3",
      "selected": [
        "/map/?p=SHR-A1",
        "/map/?p=SHR-A2",
      ],
    }
  `);
});

it('restores the expanded row and selection at each level of similar offers', async () => {
  history.replaceState(null, '', '/buy/?q=A1&sort=-area');
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json({
      code: url.split('/').at(-1)?.split('.')[0],
      labelM: [20, 12],
      sides: [],
      neighbors: [],
      history: []
    })
  );
  const view = render(Catalog, { props: { rows } });
  for (const id of ['A1', 'A2']) {
    await fireEvent.click(await view.findByRole('button', { name: `Участок ${id}, Ривер` }));
    await fireEvent.click(await view.findByRole('button', { name: /Посмотреть/ }));
  }
  for (const id of ['A2', 'A1']) {
    await fireEvent.click(view.getByRole('button', { name: /Назад/ }));
    expect(
      view.getByRole('button', { name: `Участок ${id}, Ривер` }).getAttribute('aria-expanded')
    ).toBe('true');
  }
  expect(location.search).toBe('?q=A1&sort=-area');
});
