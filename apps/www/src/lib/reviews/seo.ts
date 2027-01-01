import { buildWebPage, type GraphEntity } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';

import type { BreadcrumbItem } from '@/lib/breadcrumbs';
import { ids, pageSchema, publisherRef, schemaLanguage } from '@/lib/json-ld';
import type { PageEntity, PageInput } from '@/lib/json-ld-types';
import type { EntityMentionType } from '@/lib/mentions';
import { absoluteUrl } from '@/lib/site';

import { reviewsRulesUrl, reviewsUrl } from './routes';
import {
  REVIEW_ASPECT_ORGANIZATIONS,
  REVIEW_AUTHOR_FALLBACK,
  type ReviewOrganizationAspectType
} from './schema';
import type { Review } from './types';
import {
  formatReviewArea,
  formatReviewAspectLabel,
  formatReviewAspectType,
  formatReviewTitle,
  sortReviewAspects
} from './view';

interface ReviewsCollectionPageInput extends PageInput {
  readonly items: readonly Review[];
}

interface ReviewPageInput {
  readonly review: Review;
  readonly description: string;
  readonly breadcrumbs?: readonly BreadcrumbItem[];
}

const collectionUrl = absoluteUrl(reviewsUrl());
const placeRef = { '@id': `${absoluteUrl('/815/compare/settlements/shelkovo/')}#place` };

const collectionPage = buildWebPage(
  {
    name: 'Отзывы собственников',
    url: collectionUrl,
    isPartOf: { '@id': ids.website },
    inLanguage: schemaLanguage,
    about: placeRef
  },
  ids,
  'CollectionPage'
);

const shelkovoPlace: GraphEntity = {
  '@type': 'Place',
  '@id': placeRef['@id'],
  name: 'КП Шелково',
  alternateName: ['Шелково', 'Шелково Эко Клаб'],
  url: 'https://kpshelkovo.ru/',
  address: 'Московская область, городской округ Ступино'
};

const reviewLocationSchema = (review: Review): GraphEntity => ({
  '@type': 'Place',
  name: formatReviewArea(review.area),
  containedInPlace: placeRef
});

const reviewAuthorSchema = (review: Review): GraphEntity => ({
  '@type': 'Person',
  name: review.author ?? REVIEW_AUTHOR_FALLBACK
});

const REVIEW_MENTION_SCHEMA_TYPES = {
  person: 'Person',
  place: 'Place'
} as const satisfies Readonly<Record<EntityMentionType, 'Person' | 'Place'>>;

const reviewMentionsSchema = (review: Review): readonly GraphEntity[] =>
  review.mentions.map((mention) => ({
    '@type': REVIEW_MENTION_SCHEMA_TYPES[mention.type],
    name: mention.label,
    url: absoluteUrl(mention.htmlUrl)
  }));

const countWords = (text: string): number => text.split(/\s+/u).length;

const reviewedOrganizationSchema = (type: ReviewOrganizationAspectType): GraphEntity => ({
  '@type': 'Organization',
  name: REVIEW_ASPECT_ORGANIZATIONS[type].name
});

const reviewEntitySchemas = (review: Review): readonly PageEntity[] => {
  const url = review.canonical;
  return sortReviewAspects(review.aspects).flatMap((aspect) => {
    if (aspect.type === 'place' || !aspect.rating) {
      return [];
    }

    const reviewBody = aspect.body ? extractMarkdownText(aspect.body) : undefined;

    return [
      {
        '@type': 'Review',
        '@id': `${url}#review-${aspect.type}`,
        identifier: `${review.id}-${aspect.type}`,
        name: `${formatReviewTitle(review)}. ${formatReviewAspectLabel(aspect.type)}`,
        author: reviewAuthorSchema(review),
        publisher: publisherRef,
        datePublished: review.publishedIso,
        url,
        mainEntityOfPage: { '@id': ids.webPage(url) },
        isPartOf: { '@id': ids.webPage(collectionUrl) },
        inLanguage: schemaLanguage,
        isAccessibleForFree: true,
        publishingPrinciples: absoluteUrl(reviewsRulesUrl()),
        itemReviewed: reviewedOrganizationSchema(aspect.type),
        contentLocation: reviewLocationSchema(review),
        reviewAspect: formatReviewAspectType(aspect.type),
        reviewBody,
        wordCount: reviewBody ? countWords(reviewBody) : undefined,
        reviewRating: {
          '@type': 'Rating',
          ratingValue: aspect.rating,
          bestRating: 5,
          worstRating: 1
        }
      }
    ];
  });
};

const itemListSchema = (url: string, pages: readonly PageEntity[]) => ({
  '@type': 'ItemList',
  '@id': `${url}#items`,
  url,
  numberOfItems: pages.length,
  itemListOrder: 'https://schema.org/ItemListOrderDescending',
  itemListElement: pages.map((page, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: page.name,
    url: page.url,
    item: { '@id': page['@id'] }
  }))
});

export const reviewsCollectionPageSchema = (
  input: ReviewsCollectionPageInput
): readonly GraphEntity[] => {
  const url = absoluteUrl(input.url);
  const pages = input.items.map((review) => ({
    '@type': 'ItemPage',
    '@id': ids.webPage(review.canonical),
    name: formatReviewTitle(review),
    url: review.canonical
  }));
  const list = pages.length ? itemListSchema(url, pages) : undefined;
  const rulesUrl = absoluteUrl(reviewsRulesUrl());
  const graph = pageSchema(
    'CollectionPage',
    input,
    {
      isAccessibleForFree: true,
      publisher: publisherRef,
      about: placeRef,
      publishingPrinciples: rulesUrl,
      significantLink: url !== rulesUrl ? rulesUrl : undefined,
      dateModified: input.items[0]?.publishedIso,
      hasPart: list?.itemListElement.map(({ item }) => item)
    },
    list
  );
  return [...graph, shelkovoPlace, ...pages];
};

export const reviewPageSchema = (input: ReviewPageInput): readonly GraphEntity[] => {
  const { review } = input;
  const url = review.canonical;
  const reviewEntities = reviewEntitySchemas(review);
  const reviewBody = extractMarkdownText(review.body);
  const mentions = reviewMentionsSchema(review);
  const graph = pageSchema(
    'WebPage',
    {
      name: formatReviewTitle(review),
      description: input.description,
      url,
      breadcrumbs: input.breadcrumbs
    },
    {
      '@type': 'ItemPage',
      identifier: review.id,
      datePublished: review.publishedIso,
      author: reviewAuthorSchema(review),
      isAccessibleForFree: true,
      publisher: publisherRef,
      about: placeRef,
      contentLocation: reviewLocationSchema(review),
      text: reviewBody,
      wordCount: reviewBody ? countWords(reviewBody) : undefined,
      mentions: mentions.length ? mentions : undefined,
      relatedLink: absoluteUrl(reviewsRulesUrl())
    },
    reviewEntities
  );
  return reviewEntities.length
    ? [...graph, shelkovoPlace, collectionPage]
    : [...graph, shelkovoPlace];
};
