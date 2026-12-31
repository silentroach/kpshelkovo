import { describe, expect, it } from 'vitest';

import { newsArticleSchema, techArticleSchema } from '../seo';

const article = { url: '/news/2026/01/gallery/', name: 'Gallery', description: 'Photos' };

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
    const [schema] = newsArticleSchema({
      ...article,
      photos: [first, second, { ...first, caption: 'Repeated' }]
    });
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
    const [schema] = newsArticleSchema({ ...article, photos: [] });
    expect(schema?.image).toBeUndefined();
  });
});
