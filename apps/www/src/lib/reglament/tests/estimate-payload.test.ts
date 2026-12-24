import { expect, it, vi } from 'vitest';

vi.mock('@/data/reglament/estimate-details-2026', () => {
  throw new Error('Сводная смета не должна загружать детализацию');
});

it('publishes the monthly tariff in Markdown and JSON without loading estimate details', async () => {
  vi.stubEnv('SITE', 'https://example.com');
  vi.stubEnv('BASE_URL', '/');
  const markdownRoute = await import('@/pages/815/regulation/index.md');
  const jsonRoute = await import('@/pages/815/regulation/data/estimate-2026.json');
  const markdown = await (await markdownRoute.GET({} as never)).text();
  const response = await jsonRoute.GET({} as never);

  expect(markdown).toContain('`tariff_per_sotka_month`');
  expect(markdown).not.toContain('₽/сотка/мес');
  expect(await response.text()).toContain('tariff_per_sotka_month');
  expect(response.headers.get('Link')).toContain(
    '/815/regulation/schemas/estimate-2026.schema.json'
  );
});
