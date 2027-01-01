/// <reference types="astro/client" />

import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';

import { SEARCH_SECTIONS } from '@/lib/search/sections';
import type { SearchDocument, SearchScope } from '@/lib/search/types';
import { createAstroContainer } from '@/test/astro-container';

// @ts-expect-error Astro component modules are resolved by Astro/Vitest at test time.
import BaseLayout from './BaseLayout.astro';

const renderLayout = async (pathname: string) => {
  const container = await createAstroContainer();

  return container.renderToString(BaseLayout, {
    request: new Request(`https://example.com${pathname}`)
  });
};

const searchDocument = (scope: SearchScope, description?: string): SearchDocument => ({
  scope,
  title: 'Чистый заголовок',
  description,
  section: SEARCH_SECTIONS.news,
  publishedAt: '2026-08-14',
  tags: ['тариф', 'дороги'],
  aliases: ['как проехать к дому']
});

describe('BaseLayout site header', () => {
  it('shows the common site header on tariff pages', async () => {
    const html = await renderLayout('/815/compare/');

    expect(html).toContain('<header class="site-header');
  });

  it('shows the common site header on the home page', async () => {
    const html = await renderLayout('/');

    expect(html).toContain('class="ui-root-site site-has-header');
    expect(html.match(/data-search-trigger/g)).toHaveLength(2);
  });
});

describe('BaseLayout Telegram delivery', () => {
  it('only includes the Telegram client script for a real embed in the slot', async () => {
    const container = await createAstroContainer();
    const embed = '<div class="telegram-embed"></div>';
    const renderContent = (content: string) =>
      container.renderToString(BaseLayout, {
        slots: { default: content }
      });

    const withEmbed = await renderContent(embed);
    const exampleOnly = await renderContent('&lt;div class="telegram-embed"&gt;');
    expect(withEmbed.match(/<div class="telegram-embed">/gu)).toHaveLength(1);
    expect(withEmbed).toContain('TelegramWidgetScript.astro');
    expect(exampleOnly).not.toContain('TelegramWidgetScript.astro');
  });
});

describe('BaseLayout social metadata', () => {
  it('shares Open Graph values with Twitter and preserves explicit links on noindex pages', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/alias/?ref=share'),
      props: {
        title: 'A "quote" & B',
        description: 'A < B',
        canonical: '/page/',
        markdownAlternate: '/page/index.md',
        robots: 'noindex, follow',
        image: '/preview.jpg',
        imageWidth: 1200,
        imageHeight: 630
      }
    });
    const window = new Window();
    try {
      const { document } = window;
      document.write(html);
      const meta = document.querySelectorAll(
        'meta[property^="og:"], meta[name^="twitter:"], meta[name="robots"]'
      );
      expect({
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        markdown: document.querySelector('link[type="text/markdown"]')?.getAttribute('href'),
        ...Object.fromEntries(
          Array.from(meta, (tag) => [
            tag.getAttribute('property') ?? tag.getAttribute('name'),
            tag.getAttribute('content')
          ])
        )
      }).toMatchInlineSnapshot(`
        {
          "canonical": "https://kpshelkovo.online/page/",
          "markdown": "https://kpshelkovo.online/page/index.md",
          "og:description": "A < B",
          "og:image": "https://kpshelkovo.online/preview.jpg",
          "og:image:alt": "A "quote" & B",
          "og:image:height": "630",
          "og:image:type": "image/jpeg",
          "og:image:width": "1200",
          "og:locale": "ru_RU",
          "og:site_name": "Шелково Онлайн",
          "og:title": "A "quote" & B",
          "og:type": "website",
          "og:url": "https://kpshelkovo.online/page/",
          "robots": "noindex, follow",
          "twitter:card": "summary_large_image",
        }
      `);
    } finally {
      window.close();
    }
  });
});

describe('BaseLayout markdown discovery', () => {
  it.each([
    ['/news/', '/news/llms.txt'],
    ['/news/2026/05/example/', '/news/llms.txt'],
    ['/status/history/', '/status/llms.txt'],
    ['/status/electricity/', '/status/llms.txt'],
    ['/status/incidents/2026/05/example/', '/status/llms.txt'],
    ['/people/example/', '/people/llms.txt'],
    ['/815/compare/settlements/example/', '/815/compare/llms.txt'],
    ['/815/regulation/bullshit/', '/815/regulation/llms.txt'],
    ['/kb/example/', '/llms.txt'],
    ['/map/example/', '/llms.txt'],
    ['/meetings/example/', '/llms.txt'],
    ['/reviews/example/', '/llms.txt'],
    ['/sarafan/construction/example/', '/llms.txt'],
    ['/newsletter/', '/llms.txt']
  ])('advertises the most specific guide for %s', async (pathname, guide) => {
    const html = await renderLayout(pathname);
    expect(html).toContain(
      `<link rel="describedby" type="text/plain" href="https://kpshelkovo.online${guide}">`
    );
    expect(html).not.toContain('llms-full.txt');
  });

  it('advertises the markdown companion in HTML', async () => {
    const html = await renderLayout('/815/compare/');

    expect(html).toContain(
      '<link rel="alternate" type="text/markdown" href="https://kpshelkovo.online/815/compare/index.md">'
    );
  });

  it('keeps the canonical URL of an HTML-only catalog without advertising Markdown', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/buy/?area=10'),
      props: { markdownAlternate: false }
    });

    expect(html).toContain('<link rel="canonical" href="https://kpshelkovo.online/buy/">');
    expect(html).not.toContain('/buy/index.md');
  });

  it('does not advertise a nonexistent companion for an error page', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/404.html'),
      props: { robots: 'noindex, nofollow' }
    });

    expect(html).not.toContain('type="text/markdown"');
  });
});

describe('BaseLayout search contract', () => {
  it('renders one inert search shell outside the indexed content', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/news/'),
      props: { search: searchDocument('page') }
    });

    expect(html.match(/<dialog/g)).toHaveLength(1);
    expect(html).toContain('data-search-dialog-root');
    expect(html).toContain('data-search-input');
    expect(html.match(/data-search-trigger/g)).toHaveLength(2);
    expect(html.indexOf('<dialog')).toBeGreaterThan(html.indexOf('data-pagefind-root'));
  });

  it('does not opt a page into Pagefind by default', async () => {
    const html = await renderLayout('/news/');

    expect(html).not.toContain('data-pagefind-root');
    expect(html).not.toContain('data-pagefind-body');
  });

  it('publishes clean metadata and marks the page scope as searchable', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/news/2026/08/example/'),
      props: {
        title: 'Чистый заголовок — Новости — Шелково Онлайн',
        search: searchDocument('page', 'Описание для поиска')
      },
      slots: { default: '<h1>Чистый заголовок</h1>' }
    });

    expect(html).toContain('data-pagefind-root');
    expect(html).toContain('data-pagefind-body');
    expect(html).toContain('data-search-title="Чистый заголовок"');
    expect(html).toContain('data-search-description="Описание для поиска"');
    expect(html).toContain('data-search-section-id="news"');
    expect(html).toContain('data-search-section-label="Новости"');
    expect(html).toContain('data-search-published-at="2026-08-14"');
    expect(html).toContain('data-search-tags="тариф, дороги"');
    expect(html).toContain('data-search-aliases="как проехать к дому"');
    expect(html).toContain('tags[data-search-tags]');
    expect(html).toContain('aliases[data-search-aliases]');
    expect(html).toContain('data-pagefind-sort="date[data-search-published-at]"');
  });

  it('publishes metadata without choosing a body for manual scope', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(BaseLayout, {
      request: new Request('https://example.com/manual/'),
      props: { search: searchDocument('manual') }
    });

    expect(html).toContain('data-pagefind-root');
    expect(html).toContain('data-pagefind-meta=');
    expect(html).not.toContain('description[data-search-description]');
    expect(html).not.toContain('data-search-description');
    expect(html).not.toContain('data-pagefind-body');
  });
});
