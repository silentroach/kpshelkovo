/// <reference types="astro/client" />

import { within } from '@testing-library/svelte';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { readSchemaGraph } from '@/lib/tests/schema-graph';
// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import AssetsPage from '@/pages/815/regulation/assets/index.astro';
// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import ScenariosPage from '@/pages/815/regulation/bullshit/index.astro';
import { GET } from '@/pages/815/regulation/bullshit/index.md';
// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import RegulationPage from '@/pages/815/regulation/index.astro';
// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import OverviewPage from '@/pages/815/tldr/index.astro';
import { createAstroContainer } from '@/test/astro-container';

vi.mock('@/lib/mentions/registry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mentions/registry')>();
  return {
    ...actual,
    loadSiteMentionRegistry: async () =>
      actual.buildSiteMentionRegistry(
        [{ id: 'ykizilov', data: { name: 'Юрий Кизилов', contacts: [] } }],
        [
          { id: 'beach', data: { title: 'Пляж' } },
          { id: 'river-dam', data: { title: 'Дамба через Лопасню' } },
          { id: 'titanic', data: { title: 'Титаник' } }
        ]
      )
  };
});

// SiteHeader загружает настоящий статусный датасет; без подмены тест зависит
// от локального dev-кеша Astro (.astro/data-store.json) рабочей копии.
vi.mock('@/lib/status/load', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/status/load')>();
  return {
    ...actual,
    loadStatusData: async () => actual.buildStatusDataset([])
  };
});

const window = new Window();
afterAll(() => window.happyDOM.close());

const breadcrumbSchema = z.object({
  '@type': z.literal('BreadcrumbList'),
  itemListElement: z.array(
    z.object({
      name: z.string(),
      item: z.union([z.url(), z.object({ '@id': z.url() })]),
      position: z.number()
    })
  )
});

const tariffParents = [
  ['Главная', '/'],
  ['Тариф 815', '/815/tldr/']
] as const;
const regulationParents = [...tariffParents, ['Регламент', '/815/regulation/']] as const;

it('names each scenario checkbox by its visible heading and describes the current condition', async () => {
  const container = await createAstroContainer();
  const request = new Request(new URL('/815/regulation/bullshit/', import.meta.env.SITE));
  window.document.body.innerHTML = await container.renderToString(ScenariosPage, { request });
  const page = within(window.document.body as typeof window.document.body & HTMLElement);
  const controls = page.getAllByRole('checkbox', { checked: true });
  expect(controls).toHaveLength(4);
  for (const control of controls) {
    const description = window.document
      .getElementById(control.getAttribute('aria-describedby') ?? '')
      ?.textContent.trim();
    const name = control.closest('h3')?.textContent?.replace(/\s+/gu, ' ').trim();
    if (!name || !description) {
      throw new Error('Missing scenario heading or condition');
    }
    expect(page.getByRole('checkbox', { name, description })).toBe(control);
    expect(description).not.toContain(name);
  }
});

it('resolves the person mention and inventory link to absolute URLs in scenario Markdown', async () => {
  const response = await GET({} as never);
  const markdown = await response.text();
  const site = import.meta.env.SITE;
  expect(markdown).toContain(`[Юрий Кизилов](${new URL('/people/ykizilov/', site)})`);
  expect(markdown).toContain(`](${new URL('/815/regulation/assets/', site)})`);
});

describe('tariff section page breadcrumbs', () => {
  it.each([
    {
      path: '/815/tldr/',
      page: OverviewPage,
      expected: tariffParents
    },
    {
      path: '/815/regulation/',
      page: RegulationPage,
      expected: regulationParents
    },
    {
      path: '/815/regulation/bullshit/',
      page: ScenariosPage,
      expected: [...regulationParents, ['Аномалии сметы', '/815/regulation/bullshit/']]
    },
    {
      path: '/815/regulation/assets/',
      page: AssetsPage,
      expected: [...regulationParents, ['Общее имущество', '/815/regulation/assets/']]
    }
  ])('aligns HTML and JSON-LD on $path', async ({ path, page, expected }) => {
    const container = await createAstroContainer();
    const request = new Request(new URL(path, import.meta.env.SITE));
    window.document.body.innerHTML = await container.renderToString(page, { request });
    const document = window.document;
    if (path === '/815/tldr/') {
      expect(document.querySelector('article a[href="/map/beach/"]')).toBeTruthy();
      expect(document.querySelector('article a[href="/map/titanic/"]')).toBeTruthy();
    }
    const nav = document.querySelector('nav[aria-label="Хлебные крошки"]');
    if (!nav) {
      throw new Error('Expected page breadcrumbs');
    }

    const visible = [...nav.querySelectorAll('li')].map((item) => {
      const label = item.querySelector('[itemprop="name"]')?.textContent.trim();
      const href = item.querySelector('a')?.getAttribute('href') ?? path;
      return [label, href];
    });
    expect(visible).toEqual(expected);
    expect(nav.querySelector('[aria-current="page"]')?.textContent.trim()).toBe(
      expected.at(-1)?.[0]
    );

    const graph = readSchemaGraph(document);
    const breadcrumb = breadcrumbSchema.parse(
      graph.find((node) => node['@type'] === 'BreadcrumbList')
    );
    expect(graph.find((node) => node['@id'] === request.url)).toMatchObject({
      '@type': page === OverviewPage || page === ScenariosPage ? 'WebPage' : 'CollectionPage',
      breadcrumb: { '@id': `${request.url}#breadcrumb` }
    });
    expect(breadcrumb.itemListElement).toEqual(
      visible.map(([name, href], index) => {
        const url = new URL(href ?? path, request.url).toString();
        return {
          name,
          item: index === visible.length - 1 ? { '@id': url } : url,
          position: index + 1
        };
      })
    );
  });
});
