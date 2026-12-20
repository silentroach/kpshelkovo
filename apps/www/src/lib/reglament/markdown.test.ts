import { beforeAll, describe, expect, it } from 'vitest';

let buildFullReglamentChecksMarkdown: typeof import('./full-markdown').buildFullReglamentChecksMarkdown;
let buildFullReglamentMarkdown: typeof import('./full-markdown').buildFullReglamentMarkdown;
let buildFullReglamentServiceMapMarkdown: typeof import('./full-markdown').buildFullReglamentServiceMapMarkdown;
let buildReglamentMarkdown: typeof import('./markdown').buildReglamentMarkdown;
let estimate2026: typeof import('@/data/reglament/estimate-2026').estimate2026;

beforeAll(async () => {
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ buildReglamentMarkdown } = await import('./markdown'));
  ({
    buildFullReglamentChecksMarkdown,
    buildFullReglamentMarkdown,
    buildFullReglamentServiceMapMarkdown
  } = await import('./full-markdown'));
  ({ estimate2026 } = await import('@/data/reglament/estimate-2026'));
});

describe('reglament markdown companions', () => {
  it('keeps overview URLs, source refs and formulas machine-readable', () => {
    const markdown = buildReglamentMarkdown(estimate2026);

    for (const path of [
      '/815/regulation/bullshit/',
      '/815/regulation/bullshit/index.md',
      '/815/regulation/full.md',
      '/815/regulation/data/estimate-2026.json',
      '/815/regulation/schemas/estimate-2026.schema.json',
      '/815/regulation/openapi/estimate-2026.openapi.json',
      '/815/regulation/llms.txt'
    ])
      expect(markdown).toContain(`https://example.com${path}`);
    expect(markdown).toContain(
      '[Исходный PDF final.pdf](https://media.kpshelkovo.online/815/regulation/final.pdf)'
    );
    expect(markdown).toContain('`annual_gross / tariff_area_sotki / 12`');
    expect(markdown).not.toMatch(/llms-full|apps\/www|repo:/u);
  });

  it('keeps full-reglament thematic files as markdown links', () => {
    const markdown = buildFullReglamentMarkdown();

    expect(markdown).toMatchSnapshot();
  });

  it('keeps full-reglament ids, source refs and status codes machine-readable', () => {
    const markdown = buildFullReglamentChecksMarkdown();

    expect(markdown).toMatchSnapshot();
  });

  it('keeps road-gutter cleaning partial in the service map without adding a manual check', () => {
    const markdown = buildFullReglamentServiceMapMarkdown();
    const relevantLines = markdown
      .split('\n')
      .filter((line) => /summer-road-gutters-cleaning|`(?:explicit_found|partial)`\):/u.test(line));

    expect(relevantLines).toMatchInlineSnapshot(`
      [
        "- найдено явно (\`explicit_found\`): 5",
        "- найдено частично (\`partial\`): 14",
        "- summer-road-gutters-cleaning: частично (\`partial\`); строки сметы: cleaning-summer-manual; Летняя ручная уборка в смете рассчитана для открытых ливневых траншей. Источник не подтверждает, что они соответствуют дорожным лоткам из перечня услуг.",
      ]
    `);
    expect(markdown).toContain('https://example.com/815/regulation/data/full-2026.json');
    expect(buildFullReglamentChecksMarkdown()).not.toContain('summer-road-gutters-cleaning');
  });
});
