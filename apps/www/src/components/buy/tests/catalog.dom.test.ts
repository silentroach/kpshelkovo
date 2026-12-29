import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';

import Catalog from '@/components/buy/catalog/Catalog.svelte';
import DetailLoader from '@/components/buy/catalog/DetailLoader.svelte';
import type { BuySummary } from '@/components/buy/data/types';
import Access from '@/components/buy/parcel/Access.svelte';
import Maintenance from '@/components/buy/parcel/Maintenance.svelte';
import CompareTable from '@/components/buy/selection/CompareTable.svelte';
import { tabSelection } from '@/components/buy/selection/selection';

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

const forest: BuySummary = {
  ...rows[0]!,
  parcel: { ...rows[0]!.parcel, code: 'SHF-B1', part: 'shf', features: ['trees'] },
  offer: { source: 'developer', status: 'available', price: 3_000_000, house: {} },
  comparison: undefined,
  unitPrice: undefined
};
const snapshot = [...rows, forest];

it('shares rounded distances and maintenance estimates without filling gaps with zeroes', () => {
  const row: BuySummary = {
    ...rows[0]!,
    access: {
      perimeterM: 130,
      roadM: 25,
      asphaltM: 10,
      fullyPaved: true,
      walks: [{ slug: 'beach', name: 'Пляж', category: 'beach', meters: 452 }]
    },
    checkpoints: {
      open: { slug: 'river-checkpoint', name: 'КПП', meters: 803, gravelM: 123, asphaltM: 680 }
    }
  };
  const unknown = { ...forest, parcel: { ...forest.parcel, areaM2: undefined } };
  const table = render(CompareTable, {
    props: { rows: [row, unknown], differences: false, remove: vi.fn() }
  });
  const values = [...table.container.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => td.textContent.trim().replaceAll('\u00a0', ' '))
  );
  const details = render(Access, { props: { row } });
  const full = render(Access, { props: { row, heading: true } });
  expect(details.container.querySelector('a')).toBeNull();
  for (const value of ['≈ 800 м', '≈ 450 м']) {
    expect(details.container.textContent.replaceAll('\u00a0', ' ')).toContain(value);
    expect(full.container.textContent.replaceAll('\u00a0', ' ')).toContain(value);
    expect(values).toContainEqual([expect.stringContaining(value), '—']);
  }
  expect(details.container.textContent.replaceAll('\u00a0', ' ')).not.toContain('8 150 ₽');
  const cost = render(Maintenance, { props: { row } });
  expect(cost.container.textContent.replaceAll('\u00a0', ' ')).toContain('8 150 ₽');
  expect(values).toContainEqual([expect.stringContaining('8 150 ₽'), '—']);
  expect(details.container.textContent.replaceAll('\u00a0', ' ')).not.toMatch(/≈ (680|120) м/);
  expect(full.container.textContent.replaceAll('\u00a0', ' ')).not.toMatch(/≈ (680|120) м/);
  expect(values).toContainEqual(['≈ 120 м', '—']);
  expect(cost.container.textContent.replaceAll('\u00a0', ' ')).not.toContain('97 800 ₽');
  expect(cost.container.querySelector('a[href="/kb/ok/service-list/"]')).not.toBeNull();
  expect(full.container.querySelector('a[href="/kb/ok/service-list/"]')).toBeNull();
  expect(values).toContainEqual(['97 800 ₽', '—']);
});

it('links only destinations with a place card and keeps the closure button separate', () => {
  const closed = { slug: 'gate', name: 'КПП', meters: 300 };
  const row = {
    checkpoints: { closed },
    access: {
      perimeterM: 130,
      fullyPaved: false,
      walks: [
        { ...closed, category: 'closed-checkpoint' },
        { slug: 'park', name: 'Парк', category: 'park', meters: 450 },
        { slug: 'trail', name: 'Тропа', category: 'trail', meters: 600 }
      ]
    }
  };
  const places = new Map([
    ['gate', { url: '/map/gate/' }],
    ['park', { url: '/map/park/' }]
  ]);
  const { container } = render(Access, { props: { row, places } });
  const links = [...container.querySelectorAll('a')];
  expect(links.map((link) => `${link.textContent}: ${link.getAttribute('href')}`))
    .toMatchInlineSnapshot(`
    [
      "КПП: /map/gate/",
      "Парк: /map/park/",
    ]
  `);
  expect(container.querySelector('dt button')?.closest('a')).toBeNull();
  expect(container.textContent.replace(/\s+/g, ' ')).toContain('Тропа ≈ 600 м · 8 мин');
});

it.each([750, 450])('shows checkpoint distances once for a %i m walk', (meters) => {
  const open = { slug: 'river-checkpoint', name: 'КПП Ривер', meters: 750 };
  const row: BuySummary = {
    ...rows[0]!,
    checkpoints: { open, closed: { slug: 'park-checkpoint', name: 'КПП Парк', meters: 300 } },
    access: {
      perimeterM: 130,
      fullyPaved: false,
      walks: [
        { ...open, category: 'checkpoint', meters },
        { slug: 'park-checkpoint', name: 'КПП Парк', category: 'closed-checkpoint', meters: 300 }
      ]
    }
  };
  const { container } = render(Access, { props: { row } });
  const routes = (name: string) =>
    [...container.querySelectorAll('dt')]
      .filter((term) => term.textContent.includes(name))
      .map((term) =>
        `${term.textContent} ${term.nextElementSibling?.textContent}`.replace(/\s+/g, ' ')
      );
  const closed = routes('КПП Парк').join(' ');
  expect(closed.match(/300 м/g)).toHaveLength(1);
  expect(closed).toContain('4 мин');
  const riverRoutes = routes(open.name);
  if (meters === open.meters) {
    expect(riverRoutes).toHaveLength(1);
    expect(riverRoutes[0]?.match(/750 м/g)).toHaveLength(1);
    expect(riverRoutes[0]).toContain('10 мин');
  } else {
    expect(riverRoutes.join(' ')).toContain('750 м');
    expect(riverRoutes.join(' ')).toContain('450 м');
  }
});

function river(query = '') {
  history.replaceState(null, '', `/buy/river/${query}`);
  return render(Catalog, { props: { rows: snapshot, part: 'shr' } });
}

const offerIds = (container: HTMLElement) =>
  [...container.querySelectorAll('[id^="offer-"]')].map(({ id }) => id.slice(6));

afterEach(() => {
  tabSelection.clear();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.clear();
});

function phoneCatalog(query = '', offers = rows) {
  history.replaceState(null, '', `/buy/${query}`);
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
  return render(Catalog, { props: { rows: offers } });
}

it('marks only the reserved offer with a named lock before its full price', () => {
  const reserved: BuySummary = {
    ...forest,
    offer: { source: 'developer', status: 'reserved', price: 3_000_000 }
  };
  const view = phoneCatalog('', [reserved, ...rows]);
  const lock = view.getByRole('img', { name: 'Забронирован' });
  expect(lock.title).toBe('Забронирован');
  const afterLock = document.createRange();
  afterLock.selectNodeContents(lock.closest('td')!);
  afterLock.setStartAfter(lock);
  expect(afterLock.toString().trim().replaceAll('\u00a0', ' ')).toBe('3 000 000 ₽');
});

it.each([undefined, 'shr', 'shf', 'shp', 'shv'] as const)(
  'restores and clears asphalt filters (%s)',
  async (part) => {
    history.replaceState(null, '', '/buy/?asphalt=1&paved=1&sort=-checkpoint');
    const area = part ?? 'shr';
    const local = rows.map((row, i) => ({
      ...row,
      parcel: { ...row.parcel, part: area, code: `${area.toUpperCase()}-A${i + 1}` },
      access: {
        perimeterM: 130,
        roadM: 25,
        asphaltM: i === 0 ? 0 : 10,
        fullyPaved: i !== 1,
        walks: []
      }
    }));
    const view = render(Catalog, { props: { rows: local, part } });
    const reset = await view.findByRole('button', { name: 'Сбросить всё' });
    expect(offerIds(view.container)).toEqual([local[2]!.parcel.code]);
    await fireEvent.click(reset);
    expect(offerIds(view.container)).toHaveLength(3);
    expect(location.search).toBe('');
  }
);

it('keeps the filter draft private until confirmation and discards it on Back', async () => {
  const view = phoneCatalog('?q=A&sort=-area');
  const edit = await view.findByRole('button', { name: 'Фильтры' });
  await fireEvent.click(edit);
  await fireEvent.input(view.getByRole('textbox', { name: /Цена до/ }), {
    target: { value: '3000000' }
  });
  expect(view.getByRole('button', { name: /Показать 0/ })).toBeTruthy();
  expect(location.search).toBe('?q=A&sort=-area');
  history.back();
  await waitFor(() => expect(view.queryByRole('dialog')).toBeNull());
  await fireEvent.click(edit);
  const price = view.getByRole('textbox', { name: /Цена до/ });
  expect(price.getAttribute('aria-invalid')).not.toBe('true');
  expect(view.getByRole('button', { name: /Показать 3/ })).toBeTruthy();
  await fireEvent.input(price, { target: { value: '3000000' } });
  await fireEvent.click(view.getByRole('button', { name: /Показать 0/ }));
  await waitFor(() => expect(location.search).toContain('priceTo=3000000'));
  expect(view.queryByRole('button', { name: /Участок A1/ })).toBeNull();
});

it('returns focus to the same offer and keeps independent selections from both screens', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  const view = phoneCatalog('?p=SHR-A2');
  const row = await view.findByRole('button', { name: 'Участок A2, Ривер' });
  const star = view.getByRole('button', { name: 'В избранное: SHR-A2' });
  await fireEvent.click(star);
  expect(view.queryByRole('dialog')).toBeNull();
  await fireEvent.click(row);
  const dialog = view.getByRole('dialog');
  const compare = dialog.querySelector('button[aria-label^="К сравнению"]');
  if (!compare) {
    throw new Error('Missing comparison toggle');
  }
  expect(compare.getAttribute('aria-pressed')).toBe('false');
  await fireEvent.click(compare);
  await fireEvent.click(view.getByRole('button', { name: /Назад к списку/ }));
  await waitFor(() => expect(document.activeElement).toBe(row));
  expect(star.getAttribute('aria-pressed')).toBe('true');
  expect(view.getByRole('button', { name: /К сравнению/, pressed: true })).toBeTruthy();
  expect(location.search).toBe('?p=SHR-A2');
});

function pointerClick(pointerType: string, detail: number, isTrusted: boolean) {
  const click = new PointerEvent('click', { bubbles: true, pointerType, detail });
  Object.defineProperty(click, 'isTrusted', { value: isTrusted });
  return click;
}

it('focuses the filter title only for the original pointer activation', async () => {
  const view = phoneCatalog();
  const edit = await view.findByRole('button', { name: 'Фильтры' });
  await fireEvent(edit, pointerClick('touch', 1, true));
  const dialog = view.getByRole('dialog');
  expect(dialog.querySelector('h2[autofocus][tabindex="-1"]')).toBeTruthy();
  history.back();
  await waitFor(() => expect(document.activeElement).toBe(edit));
  history.forward();
  expect((await view.findByRole('dialog')).querySelector('[autofocus]')).toBeNull();
  history.back();
  await waitFor(() => expect(view.queryByRole('dialog')).toBeNull());
  await fireEvent.click(edit, { detail: 1 });
  expect(view.getByRole('dialog').querySelector('[autofocus]')).toBeNull();
});

async function openOffer(pointerType: string, detail: number, isTrusted: boolean) {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  const view = phoneCatalog();
  const row = await view.findByRole('button', { name: 'Участок A2, Ривер' });
  await fireEvent(row, pointerClick(pointerType, detail, isTrusted));
  // Дожидаемся ответа на асинхронную загрузку до восстановления fetch.
  await view.findByRole('alert');
  return { view, row, dialog: view.getByRole('dialog') };
}

it.each([
  { pointerType: 'touch', detail: 1, isTrusted: true, title: true },
  { pointerType: 'mouse', detail: 1, isTrusted: true, title: true },
  { pointerType: 'pen', detail: 1, isTrusted: true, title: true },
  { pointerType: '', detail: 0, isTrusted: true, title: false },
  { pointerType: '', detail: 1, isTrusted: true, title: false },
  { pointerType: 'mouse', detail: 0, isTrusted: true, title: false },
  { pointerType: 'touch', detail: 1, isTrusted: false, title: false }
])('chooses the initial detail focus for %o', async ({ pointerType, detail, isTrusted, title }) => {
  const { view, dialog } = await openOffer(pointerType, detail, isTrusted);
  // В happy-dom showModal() только открывает диалог, фокус выбирает сам браузер.
  const first = dialog.querySelector('[autofocus], button');
  expect(first).toBe(
    title ? dialog.querySelector('h2') : view.getByRole('button', { name: 'Назад к списку' })
  );
  if (title) {
    expect(first?.getAttribute('tabindex')).toBe('-1');
  }
});

it('returns focus on cancel and does not carry pointer autofocus into history navigation', async () => {
  const { view, row, dialog } = await openOffer('touch', 1, true);
  dialog.querySelector<HTMLElement>('h2[autofocus]')?.focus();
  await fireEvent(dialog, new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(view.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(row);
  history.forward();
  await view.findByRole('alert');
  expect(view.getByRole('dialog').querySelector('[autofocus]')).toBeNull();
});

it('returns from mobile comparison by browser history and the back button', async () => {
  localStorage.setItem('buy.compared', 'SHR-A1,SHR-A2');
  const view = phoneCatalog('?sort=-area');
  const open = await view.findByRole('button', { name: 'Сравнить' });
  await fireEvent.click(open);
  expect(view.getByRole('dialog')).toBeTruthy();
  history.back();
  await waitFor(() => expect(view.queryByRole('dialog')).toBeNull());
  history.forward();
  await fireEvent.click(await view.findByRole('button', { name: 'Назад к списку' }));
  await waitFor(() => expect(document.activeElement).toBe(open));
  expect(location.search).toBe('?sort=-area');
});

it('formats a pasted price before filtering and sharing the budget', async () => {
  const view = render(Catalog, { props: { rows } });
  const input = await view.findByRole('textbox', { name: /Цена до/ });
  await fireEvent.input(input, { target: { value: '3\u202f999 999 ₽' } });
  expect(view.getByDisplayValue('3 999 999')).toBe(input);
  expect(location.search).toBe('?priceTo=3999999');
  expect(view.queryByRole('button', { name: /В избранное:/ })).toBeNull();
});

it('keeps the remaining zero erasable after deleting the leading digit', async () => {
  const view = render(Catalog, { props: { rows } });
  const input = await view.findByRole('textbox', { name: /Цена до/ });
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Expected price input');
  }
  input.value = '\u00a0000';
  input.setSelectionRange(0, 0);
  await fireEvent.input(input);
  expect(input.value).toBe('0');
  expect(input.selectionStart).toBe(1);
});

it('removes the map filter separately and preserves the search', async () => {
  history.replaceState(null, '', '/buy/?p=SHR-A2&q=A');
  const view = render(Catalog, { props: { rows } });
  const chip = await view.findByRole('button', { name: /Убрать: .*SHR-A2/ });
  expect(view.getAllByRole('button', { name: /В избранное:/ })).toHaveLength(1);
  await fireEvent.click(chip);
  expect(location.search).toBe('?q=A');
  expect(view.getAllByRole('button', { name: /В избранное:/ })).toHaveLength(rows.length);
});

it('resets the map filter even when the offer has disappeared', async () => {
  history.replaceState(null, '', '/buy/?p=SHR-A4');
  const view = render(Catalog, { props: { rows } });
  const reset = await view.findByRole('button', { name: 'Сбросить всё' });
  expect(view.queryByRole('button', { name: /В избранное:/ })).toBeNull();
  await fireEvent.click(reset);
  expect(location.search).toBe('');
  expect(view.getAllByRole('button', { name: /В избранное:/ })).toHaveLength(rows.length);
});

it('keeps the shared selection on reload after closing the dialog without replacing local lists', async () => {
  localStorage.setItem('buy.favorites', 'SHR-A3');
  localStorage.setItem('buy.compared', 'SHR-A2,SHR-A3');
  history.replaceState(null, '', '/buy/?compare=SHR-A1,SHR-A2');
  const first = render(Catalog, { props: { rows } });
  const dialog = await first.findByRole('dialog');
  if (!(dialog instanceof HTMLDialogElement)) {
    throw new Error('Expected comparison dialog');
  }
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

it('keeps an incomplete shared comparison ahead of the local pair on reload', async () => {
  localStorage.setItem('buy.compared', 'SHR-A2,SHR-A3');
  history.replaceState(null, '', '/buy/?compare=SHR-A1,SHR-A4');
  render(Catalog, { props: { rows } }).unmount();
  expect(new URL(location.href).searchParams.get('compare')).toBe('SHR-A1,SHR-A4');
  const view = render(Catalog, { props: { rows } });
  const chip = await view.findByRole('button', { name: /Убрать A1, Ривер из сравнения/ });
  await fireEvent.click(chip);
  expect(new URL(location.href).searchParams.has('compare')).toBe(false);
});

it('applies the visible favorite action to the latest list from another tab', async () => {
  const view = render(Catalog, { props: { rows } });
  const star = await view.findByRole('button', { name: 'В избранное: SHR-A1' });
  localStorage.setItem('buy.favorites', 'SHR-A2,SHR-A1');
  await fireEvent.click(star);
  expect(localStorage.getItem('buy.favorites')).toBe('SHR-A2,SHR-A1');
  localStorage.setItem('buy.favorites', 'SHR-A3');
  await fireEvent.click(star);
  expect(localStorage.getItem('buy.favorites')).toBe('SHR-A3');
});

it('keeps favorites in the tab after a failed write', async () => {
  const view = render(Catalog, { props: { rows } });
  const first = await view.findByRole('button', { name: 'В избранное: SHR-A1' });
  using write = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
    throw new Error('Storage full');
  });
  await fireEvent.click(first);
  await fireEvent.click(view.getByRole('button', { name: 'В избранное: SHR-A2' }));
  expect(view.getAllByRole('button', { name: /В избранное:/, pressed: true })).toHaveLength(2);
  expect(write).toHaveBeenCalledTimes(1);
});

function mockDetails() {
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json({
      code: url.split('/').at(-1)?.split('.')[0],
      labelM: [20, 12],
      sides: [],
      neighbors: [],
      history: []
    })
  );
}

it.each([true, false])(
  'ends the price column with monthly maintenance without a chart (similar offers: %s)',
  async (similar) => {
    mockDetails();
    const row = { ...rows[0]!, comparison: similar ? rows[0]!.comparison : undefined };
    const view = render(DetailLoader, { props: { row, onsimilar: vi.fn() } });
    const term = await view.findByText('Обслуживание ОК', { selector: 'dt' });
    expect(term.nextElementSibling?.textContent.replaceAll('\u00a0', ' ')).toBe('≈ 8 150 ₽/мес.');
    const costs = term.closest('.prices > dl:last-child');
    expect(costs).not.toBeNull();
    if (similar) {
      expect(costs?.previousElementSibling?.querySelector('button')).toBeTruthy();
    } else {
      expect(costs?.previousElementSibling).toBeNull();
    }
  }
);

it('retries failed details and clears the old scheme when switching offers', async () => {
  const request = Promise.withResolvers<Response>();
  vi.stubGlobal('fetch', () => request.promise);
  const onloaded = vi.fn();
  const view = render(DetailLoader, {
    props: { row: structuredClone(rows[0]), onsimilar: vi.fn(), onloaded }
  });
  expect(view.queryByRole('status')).toBeNull();
  expect(await view.findByRole('status')).toBeTruthy();
  request.resolve(new Response('', { status: 503 }));
  expect(await view.findByRole('alert')).toBeTruthy();
  expect(view.queryByRole('status')).toBeNull();
  expect(onloaded).not.toHaveBeenCalled();

  mockDetails();
  await fireEvent.click(view.getByRole('button', { name: 'Повторить' }));
  expect(await view.findByRole('group', { name: /A1/ })).toBeTruthy();
  expect(view.queryByRole('alert')).toBeNull();
  expect(onloaded).toHaveBeenCalledOnce();

  await view.rerender({ row: structuredClone(rows[1]) });
  expect(await view.findByRole('group', { name: /A2/ })).toBeTruthy();
  expect(view.queryByRole('group', { name: /A1/ })).toBeNull();
});

it('restores a small selection from its URL and returns to the original row without a median', async () => {
  mockDetails();
  history.replaceState(null, '', '/buy/river/?similar=SHR-A1');
  const origin = { ...rows[0]!, comparison: undefined, similarCodes: ['SHR-A3'] };
  const view = render(Catalog, { props: { rows: [origin, ...rows.slice(1)], part: 'shr' } });
  const back = await view.findByRole('button', { name: /Назад/ });
  expect(offerIds(view.container)).toEqual(['SHR-A3']);
  expect(view.queryByRole('button', { name: /Как считаем/ })).toBeNull();
  await fireEvent.click(back);
  expect(location.search).toBe('');
  expect((await view.findByRole('link', { name: 'Карточка участка' })).getAttribute('href')).toBe(
    '/buy/river/a1/'
  );
  await fireEvent.click(view.getByRole('button', { name: /Посмотреть/ }));
  expect(location.search).toBe('?similar=SHR-A1');
  expect(offerIds(view.container)).toEqual(['SHR-A3']);
});

it.each([true, false])(
  'returns from a shared similar list to a mobile detail screen, then to its row (median: %s)',
  async (median) => {
    mockDetails();
    const offers = median
      ? rows
      : [{ ...rows[0]!, comparison: undefined, similarCodes: ['SHR-A3'] }, ...rows.slice(1)];
    const view = phoneCatalog('?similar=SHR-A1', offers);
    await fireEvent.click(await view.findByRole('button', { name: /Назад/ }));
    expect(await view.findByRole('dialog', { name: /A1/ })).toBeTruthy();
    await fireEvent.click(await view.findByRole('button', { name: /Посмотреть/ }));
    expect(location.search).toBe('?similar=SHR-A1');
    history.back();
    await view.findByRole('dialog', { name: /A1/ });
    history.back();
    await waitFor(() => expect(document.activeElement?.id).toBe('offer-SHR-A1'));
    expect(location.search).toBe('');
  }
);

it('restores the expanded row and selection at each level of similar offers', async () => {
  history.replaceState(null, '', '/buy/?q=A1&sort=-area');
  mockDetails();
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

it('ограничивает каталог частью при загрузке, сортировке, сбросе и возврате из аналогов', async () => {
  mockDetails();
  const view = river('?parts=shf&p=SHF-B1&features=trees&sort=-code');
  await view.findByRole('button', { name: 'Сбросить всё' });
  expect(location.search).toBe('?p=SHF-B1&sort=-code');
  expect(offerIds(view.container)).toEqual([]);
  expect(view.queryByRole('group', { name: 'Части Шелково' })).toBeNull();
  expect(view.container.querySelector('input[value="trees"]')).toBeNull();
  await fireEvent.click(view.getByRole('button', { name: /Убрать: .*SHF-B1/ }));
  expect(offerIds(view.container)).toEqual(codes.toReversed());
  await fireEvent.click(view.getByRole('button', { name: 'Участок A2' }));
  await fireEvent.click(await view.findByRole('button', { name: /Посмотреть/ }));
  expect(offerIds(view.container)).toEqual(['SHR-A1', 'SHR-A3']);
  await fireEvent.click(view.getByRole('button', { name: /Назад/ }));
  expect(location.search).toBe('?sort=-code');
  expect(offerIds(view.container)).toEqual(codes.toReversed());
  await fireEvent.click(view.getByRole('button', { name: /В избранное: SHR-A2/ }));
  await fireEvent.click(view.getByRole('button', { name: /Избранное/ }));
  await fireEvent.click(view.getByRole('button', { name: 'Сбросить всё' }));
  expect(offerIds(view.container)).toEqual(codes);
});

it('сохраняет номер, бюджет и сортировку в ссылке на совпадения в других частях', async () => {
  const view = river('?q=B1&priceTo=4000000&sort=-area');
  const alternative = await view.findByRole('link', { name: /других частях.*1 участок/ });
  const href = alternative.getAttribute('href');
  expect(href).toBe('/buy/?q=B1&priceTo=4000000&sort=-area');
  await fireEvent.input(view.getByRole('textbox', { name: /Цена до/ }), {
    target: { value: '2000000' }
  });
  expect(view.queryByRole('link', { name: /других частях/ })).toBeNull();
  view.unmount();
  history.replaceState(null, '', href);
  const all = render(Catalog, { props: { rows: snapshot } });
  await all.findByRole('button', { name: 'Участок B1, Форест' });
  expect(offerIds(all.container)).toEqual(['SHF-B1']);
});

it('сохраняет заголовок и карту части без предложений', async () => {
  const view = render(Catalog, { props: { rows, part: 'shf' } });
  await view.findByRole('heading', { level: 1, name: /Шелково Форест/ });
  expect(
    view.getAllByRole('link', { name: 'Участки на карте' }).map((a) => a.getAttribute('href'))
  ).toEqual(['/map/?l=shf', '/map/?l=shf']);
  expect(offerIds(view.container)).toEqual([]);
});

it('ограничивает поисковый текст сводкой без ссылок, управления и строк', async () => {
  const view = render(Catalog, { props: { rows: snapshot } });
  const indexed = () => Array.from(view.container.querySelectorAll('[data-pagefind-body]'));
  const check = () => {
    expect(indexed()).toContain(view.getByText(/^В каталоге/));
    expect(indexed().some((node) => node.querySelector('a,button,input,table'))).toBe(false);
  };
  check();
  await view.rerender({ rows: snapshot, part: 'shr' });
  check();
});

it('сохраняет все слова подсветки при восстановлении фильтров каталога', async () => {
  const view = river('?h=Ривер&h=цены&parts=shf');
  await view.findByRole('button', { name: 'Участок A1' });
  const params = new URLSearchParams(location.search);
  expect(params.getAll('h')).toEqual(['Ривер', 'цены']);
  expect(params.has('parts')).toBe(false);
});

it('сохраняет сводку при выборе части в общем каталоге', async () => {
  const view = render(Catalog, { props: { rows: snapshot } });
  const riverButton = await view.findByRole('button', { name: /Ривер 3/ });
  const summary = view.container.querySelector('span[data-pagefind-body]')?.textContent;
  await fireEvent.click(riverButton);
  expect(location.search).toBe('?parts=shr');
  expect(offerIds(view.container)).toEqual(codes);
  expect(view.container.querySelector('span[data-pagefind-body]')?.textContent).toBe(summary);
});

it('восстанавливает местное избранное и открывает всё актуальное избранное без кодов в URL', async () => {
  localStorage.setItem('buy.favorites', 'SHR-A1,SHF-B1,SHF-B9');
  const view = river('?favorites=1');
  const all = await view.findByRole('link', { name: /Всё избранное \(2\)/ });
  expect(offerIds(view.container)).toEqual(['SHR-A1']);
  expect(all.getAttribute('href')).toBe('/buy/?favorites=1');
  await fireEvent.click(view.getByRole('button', { name: 'В избранное: SHR-A1' }));
  expect(offerIds(view.container)).toEqual([]);
  const href = view.getByRole('link', { name: /Всё избранное \(1\)/ }).getAttribute('href');
  expect(location.search).toBe('?favorites=1');
  view.unmount();
  history.replaceState(null, '', href);
  const next = render(Catalog, { props: { rows: snapshot } });
  await next.findByRole('button', { name: 'Участок B1, Форест' });
  expect(offerIds(next.container)).toEqual(['SHF-B1']);
});

it('отделяет совпадения по бюджету от всего избранного', async () => {
  localStorage.setItem('buy.favorites', 'SHR-A1,SHF-B1');
  const view = river('?favorites=1&priceTo=3000000');
  const link = await view.findByRole('link', { name: /других частях.*1 участок/ });
  expect(link.getAttribute('href')).toBe('/buy/?priceTo=3000000&favorites=1');
  expect(view.getByRole('link', { name: /Всё избранное \(2\)/ }).getAttribute('href')).toBe(
    '/buy/?favorites=1'
  );
});

it.each(['read', 'write'])(
  'сохраняет выбор между частями при отказе хранилища: %s',
  async (failure) => {
    if (failure === 'read') {
      vi.stubGlobal('localStorage', undefined);
    } else {
      vi.stubGlobal('localStorage', {
        getItem: () => null,
        setItem() {
          throw new Error('Storage full');
        }
      });
    }
    const first = river();
    await fireEvent.click(await first.findByRole('button', { name: 'В избранное: SHR-A1' }));
    await fireEvent.click(first.getByRole('button', { name: 'К сравнению: SHR-A1' }));
    first.unmount();
    history.replaceState(null, '', '/buy/forest/?favorites=1');
    const next = render(Catalog, { props: { rows: snapshot, part: 'shf' } });
    expect(await next.findByRole('link', { name: /Всё избранное \(1\)/ })).toBeTruthy();
    expect(next.getByRole('button', { name: /Убрать A1, Ривер/ })).toBeTruthy();
    expect(location.search).toBe('?favorites=1');
    next.unmount();
    const back = river();
    await fireEvent.click(
      await back.findByRole('button', { name: 'В избранное: SHR-A1', pressed: true })
    );
    await fireEvent.click(back.getByRole('button', { name: 'К сравнению: SHR-A1', pressed: true }));
    back.unmount();
    const cleared = river();
    expect(
      await cleared.findByRole('button', { name: 'В избранное: SHR-A1', pressed: false })
    ).toBeTruthy();
    expect(
      cleared.getByRole('button', { name: 'К сравнению: SHR-A1', pressed: false })
    ).toBeTruthy();
  }
);

it('открывает ссылку на сравнение в общем каталоге даже при запрете хранилища', async () => {
  localStorage.setItem('buy.compared', 'SHF-B1,SHR-A2');
  const view = river('?q=A1');
  await fireEvent.click(await view.findByRole('button', { name: 'Сравнить' }));
  await fireEvent.click(view.getByRole('button', { name: 'Получить ссылку' }));
  const url = view.getByText(/^https?:/).textContent;
  expect(url).toBe(`${location.origin}/buy/?compare=SHF-B1,SHR-A2`);
  view.unmount();
  vi.stubGlobal('localStorage', undefined);
  history.replaceState(null, '', url);
  const recipient = render(Catalog, { props: { rows: snapshot } });
  const dialog = await recipient.findByRole('dialog');
  expect(
    [...dialog.querySelectorAll('a[href^="/map/"]')].map((a) => a.getAttribute('href'))
  ).toEqual(['/map/?p=SHF-B1', '/map/?p=SHR-A2']);
  await fireEvent.click(recipient.getByRole('button', { name: 'Закрыть' }));
  await waitFor(() => expect(recipient.queryByRole('dialog')).toBeNull());
  expect(offerIds(recipient.container)).toEqual(['SHF-B1', ...codes]);
});

it('возвращается из сравнения двух частей к местной выдаче на телефоне', async () => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
  localStorage.setItem('buy.compared', 'SHF-B1,SHR-A1');
  const view = river('?parts=shf&sort=-code');
  const open = await view.findByRole('button', { name: 'Сравнить' });
  await fireEvent.click(open);
  const dialog = view.getByRole('dialog');
  expect(dialog.textContent).toContain('Форест');
  expect(dialog.textContent).toContain('Ривер');
  history.back();
  await waitFor(() => expect(document.activeElement).toBe(open));
  expect(offerIds(view.container)).toEqual(codes.toReversed());
  expect(location.search).toBe('?sort=-code');
  await fireEvent.click(view.getByRole('button', { name: 'Фильтры' }));
  expect(view.queryByRole('group', { name: 'Части Шелково' })).toBeNull();
});
