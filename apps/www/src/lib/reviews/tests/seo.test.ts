import { assembleGraph } from '@jdevalk/seo-graph-core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Review } from '../types';

let reviewPageSchema: typeof import('../seo').reviewPageSchema;
let reviewsCollectionPageSchema: typeof import('../seo').reviewsCollectionPageSchema;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

beforeAll(async () => {
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ reviewPageSchema, reviewsCollectionPageSchema } = await import('../seo'));
});

const review = {
  id: '2026-06-25-life-in-shelkovo-forest',
  slug: 'life-in-shelkovo-forest',
  title: 'Год жизни в Шелково',
  author: 'Алексей',
  area: 'forest',
  publishedAt: new Date('2026-06-25T00:00:00.000Z'),
  publishedIso: '2026-06-25',
  url: '/reviews/2026-06-25-life-in-shelkovo-forest/',
  markdownUrl: '/reviews/2026-06-25-life-in-shelkovo-forest/index.md',
  canonical: 'https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/',
  body: 'Основной **текст** отзыва.\n\nВторой абзац.',
  aspects: [
    { type: 'management', rating: 2 },
    { type: 'place', rating: 5 },
    { type: 'developer', rating: 3, body: 'Дороги еще строят.' }
  ],
  mentions: []
} satisfies Review;

describe('reviews schema', () => {
  it('resolves references within each review graph', () => {
    const description = review.title;
    const collection = { name: 'Отзывы', description, url: '/reviews/' };
    const graphs = [
      reviewsCollectionPageSchema({ ...collection, items: [review] }),
      reviewsCollectionPageSchema({ ...collection, url: '/reviews/rules/', items: [] }),
      reviewPageSchema({ review, description }),
      reviewPageSchema({ review: { ...review, aspects: [] }, description })
    ];
    using warn = vi.spyOn(console, 'warn');
    for (const graph of graphs) {
      assembleGraph(graph, { warnOnDanglingReferences: true });
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves detail and collection JSON-LD unchanged when a list excerpt is selected', () => {
    const selected: Review = { ...review, excerpt: 'Второй абзац.' };
    const description = 'Отзыв Алексея о жизни в Шелково.';
    const collectionInput = {
      name: 'Отзывы собственников',
      description,
      url: '/reviews/'
    };

    expect(reviewPageSchema({ review: selected, description })).toEqual(
      reviewPageSchema({ review, description })
    );
    expect(reviewsCollectionPageSchema({ ...collectionInput, items: [selected] })).toEqual(
      reviewsCollectionPageSchema({ ...collectionInput, items: [review] })
    );
  });

  it('shortens generated names without shortening JSON-LD dates or URLs', () => {
    const schema = reviewPageSchema({
      review: { ...review, title: undefined },
      description: 'Отзыв Алексея о жизни в Шелково.'
    });

    expect(
      schema
        .filter((item) => item['@type'] === 'ItemPage' || item['@type'] === 'Review')
        .map((item) => ({
          name: item.name,
          datePublished: item.datePublished,
          url: item.url
        }))
    ).toMatchInlineSnapshot(`
      [
        {
          "datePublished": "2026-06-25",
          "name": "Отзыв собственника от 25 июня",
          "url": "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/",
        },
        {
          "datePublished": "2026-06-25",
          "name": "Отзыв собственника от 25 июня. Застройщик",
          "url": "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/",
        },
        {
          "datePublished": "2026-06-25",
          "name": "Отзыв собственника от 25 июня. Обслуживание",
          "url": "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/",
        },
      ]
    `);
  });

  it('connects the collection, item list, and review entities', () => {
    const schema = reviewsCollectionPageSchema({
      name: 'Отзывы собственников',
      description: 'Отзывы текущих собственников.',
      url: '/reviews/',
      items: [review],
      breadcrumbs: [{ label: 'Главная', href: '/' }, { label: 'Отзывы' }]
    });

    const [collection, list] = schema;
    const [page, ...entities] = reviewPageSchema({ review, description: review.title });
    const ratings = entities.filter((item) => item['@type'] === 'Review');
    expect(ratings).toHaveLength(2);
    expect(page?.['@id']).toBe(review.canonical);
    expect(collection?.hasPart).toEqual([{ '@id': review.canonical }]);
    expect(list?.itemListElement).toMatchObject([{ item: { '@id': review.canonical } }]);
    for (const rating of ratings) {
      expect(rating).toMatchObject({
        mainEntityOfPage: { '@id': review.canonical },
        isPartOf: { '@id': collection?.['@id'] }
      });
    }
    expect(schema).toMatchSnapshot();
  });

  it('links an empty collection to the site and its current breadcrumb', () => {
    const url = '/reviews/rules/';
    const canonical = 'https://example.com/reviews/rules/';
    const [page, crumbs] = reviewsCollectionPageSchema({
      name: 'Правила',
      description: 'Правила публикации',
      url,
      items: [],
      breadcrumbs: [{ label: 'Отзывы', href: '/reviews/' }, { label: 'Правила' }]
    });
    expect(page).toMatchObject({
      '@id': canonical,
      publisher: { '@id': 'https://example.com/#/schema.org/Organization/publisher' },
      isPartOf: { '@id': 'https://example.com/#/schema.org/WebSite' },
      potentialAction: [{ '@type': 'ReadAction', target: [canonical] }]
    });
    expect(crumbs?.itemListElement).toMatchObject([
      { name: 'Отзывы' },
      { item: { '@id': canonical } }
    ]);
    expect(page?.mainEntity).toBeUndefined();
  });

  it('publishes the page and full review without AggregateRating', () => {
    const schema = reviewPageSchema({
      review,
      description: 'Отзыв Алексея о жизни в Шелково.',
      breadcrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'Отзывы', href: '/reviews/' },
        { label: review.title }
      ]
    });

    expect(schema).toMatchSnapshot();
  });

  it('publishes people and places with their matching schema types', () => {
    const schema = reviewPageSchema({
      review: {
        ...review,
        mentions: [
          {
            type: 'person',
            slug: 'kschemelinin',
            label: 'Кирилл Щемелинин',
            htmlUrl: '/people/kschemelinin/',
            markdownUrl: '/people/kschemelinin/index.md'
          },
          {
            type: 'place',
            slug: 'apple-garden',
            label: 'Яблоневый сад',
            htmlUrl: '/map/apple-garden/',
            markdownUrl: '/map/apple-garden/index.md'
          }
        ]
      },
      description: 'Отзыв Алексея о жизни в Шелково.'
    });

    expect(schema[0]?.mentions).toMatchInlineSnapshot(`
      [
        {
          "@type": "Person",
          "name": "Кирилл Щемелинин",
          "url": "https://example.com/people/kschemelinin/",
        },
        {
          "@type": "Place",
          "name": "Яблоневый сад",
          "url": "https://example.com/map/apple-garden/",
        },
      ]
    `);
  });

  it('publishes one supported organization and rating per review aspect', () => {
    const schema = reviewPageSchema({
      review,
      description: 'Отзыв Алексея о жизни в Шелково.'
    });
    const reviews = schema.filter((item) => item['@type'] === 'Review');

    expect(
      reviews.map((item) => ({
        id: item['@id'],
        itemReviewed: item.itemReviewed,
        reviewRating: item.reviewRating
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "id": "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/#review-developer",
          "itemReviewed": {
            "@type": "Organization",
            "name": "Земля МО",
          },
          "reviewRating": {
            "@type": "Rating",
            "bestRating": 5,
            "ratingValue": 3,
            "worstRating": 1,
          },
        },
        {
          "id": "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/#review-management",
          "itemReviewed": {
            "@type": "Organization",
            "name": "ОК Комфорт",
          },
          "reviewRating": {
            "@type": "Rating",
            "bestRating": 5,
            "ratingValue": 2,
            "worstRating": 1,
          },
        },
      ]
    `);
  });

  it('keeps an unrated review as a standalone item page', () => {
    const schema = reviewPageSchema({
      review: { ...review, aspects: [] },
      description: review.title
    });
    expect(schema).toMatchObject([
      { '@type': 'ItemPage', '@id': review.canonical },
      { '@type': 'WebSite' },
      { '@type': 'Organization' },
      { '@type': 'Place', '@id': expect.any(String) }
    ]);
    expect(schema[0]?.mainEntity).toBeUndefined();
  });

  it('does not publish Review markup for an organization without a rating', () => {
    const schema = reviewPageSchema({
      review: {
        ...review,
        aspects: [
          { type: 'developer', body: 'Дороги еще строят.' },
          { type: 'management', rating: 2 }
        ]
      },
      description: 'Отзыв Алексея о жизни в Шелково.'
    });

    expect(schema[0]?.mainEntity).toEqual([{ '@id': schema[1]?.['@id'] }]);
    expect(schema.filter((item) => item['@type'] === 'Review').map((item) => item['@id']))
      .toMatchInlineSnapshot(`
      [
        "https://example.com/reviews/2026-06-25-life-in-shelkovo-forest/#review-management",
      ]
    `);
  });
});
