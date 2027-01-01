import { assert, describe, expect, it } from 'vitest';

import { ids } from '@/lib/json-ld';
import { absoluteUrl } from '@/lib/site';

import { newsArticleSchema, techArticleSchema } from '../seo';

const article = { url: '/news/2026/01/gallery/', name: 'Gallery', description: 'Photos' };

it.each([
  { type: 'NewsArticle', build: newsArticleSchema },
  { type: 'TechArticle', build: techArticleSchema }
])('links $type to its page and publisher in the same graph', ({ type, build }) => {
  const input = {
    ...article,
    breadcrumbs: [{ label: 'Home', href: '/' }, { label: article.name }],
    author: { '@type': 'Person', name: 'Alex' },
    datePublished: '2026-01-01',
    dateModified: '2026-01-02'
  };
  const graph = build(input);
  const node = (kind: string) => graph.find((item) => item['@type'] === kind);
  const url = absoluteUrl(article.url);
  const publisher = { '@id': ids.organization('publisher') };
  const breadcrumb = { '@id': ids.breadcrumb(url) };
  expect(node('BreadcrumbList')).toMatchObject(breadcrumb);
  expect(node('Organization')).toMatchObject(publisher);
  expect(node('WebSite')).toMatchObject({ '@id': ids.website, publisher });
  expect(node('WebPage')).toMatchObject({
    '@id': url,
    mainEntity: { '@id': `${url}#article` },
    isPartOf: { '@id': ids.website },
    breadcrumb
  });
  expect(node(type)).toMatchObject({
    '@id': `${url}#article`,
    url,
    mainEntityOfPage: { '@id': url },
    isPartOf: { '@id': url },
    publisher,
    headline: input.name,
    name: input.name,
    description: input.description,
    inLanguage: 'ru-RU',
    author: input.author,
    datePublished: input.datePublished,
    dateModified: input.dateModified
  });
});

it('leaves the JSON-LD context to the page graph for both article types', () => {
  for (const node of [...newsArticleSchema(article), ...techArticleSchema(article)]) {
    expect(node).not.toHaveProperty('@context');
  }
});

describe('NewsArticle gallery', () => {
  it('describes each original once in gallery order and strips caption markup', () => {
    const first = {
      url: 'https://example.com/b.jpeg',
      width: 900,
      height: 600,
      alt: 'Photo',
      caption: '**View** from [the bridge](/map/)'
    };
    const second = { url: 'https://example.com/a.jpeg', width: 600, height: 800, alt: 'Portrait' };
    const schema = newsArticleSchema({
      ...article,
      photos: [first, second, { ...first, caption: 'Repeated' }]
    }).find((item) => item['@type'] === 'NewsArticle');
    expect(schema?.image).toMatchInlineSnapshot(`
      [
        {
          "@id": "https://example.com/b.jpeg",
          "@type": "ImageObject",
          "caption": "View from the bridge",
          "contentUrl": "https://example.com/b.jpeg",
          "height": 600,
          "url": "https://example.com/b.jpeg",
          "width": 900,
        },
        {
          "@id": "https://example.com/a.jpeg",
          "@type": "ImageObject",
          "contentUrl": "https://example.com/a.jpeg",
          "height": 800,
          "url": "https://example.com/a.jpeg",
          "width": 600,
        },
      ]
    `);
  });

  it('omits image without gallery photos', () => {
    const schema = newsArticleSchema({ ...article, photos: [] }).find(
      (item) => item['@type'] === 'NewsArticle'
    );
    assert.isDefined(schema);
    expect(schema.image).toBeUndefined();
  });
});
