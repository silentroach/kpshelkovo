import type { GraphEntity } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';

import { ids, pageSchema } from '@/lib/json-ld';
import type { BreadcrumbLink, PageEntity, PageInput } from '@/lib/json-ld-types';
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

const LANG = 'ru-RU';
const publisher = { '@id': ids.organization('publisher') };

interface ReviewsCollectionPageInput extends PageInput {
  readonly items: readonly Review[];
}

interface ReviewPageInput {
  readonly review: Review;
  readonly description: string;
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}

const placeId = (): string => `${absoluteUrl('/815/compare/settlements/shelkovo/')}#place`;

const shelkovoPlaceSchema = (): GraphEntity => ({
  '@type': 'Place',
  '@id': placeId(),
  name: 'КП Шелково',
  alternateName: ['Шелково', 'Шелково Эко Клаб'],
  url: 'https://kpshelkovo.ru/',
  address: 'Московская область, городской округ Ступино'
});

const reviewLocationSchema = (review: Review): GraphEntity => ({
  '@type': 'Place',
  name: formatReviewArea(review.area),
  containedInPlace: { '@id': placeId() }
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
        publisher,
        datePublished: review.publishedIso,
        url,
        mainEntityOfPage: { '@id': ids.webPage(url) },
        isPartOf: { '@id': ids.webPage(absoluteUrl(reviewsUrl())) },
        inLanguage: LANG,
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

const itemListSchema = (url: string, reviews: readonly Review[]) => ({
  '@type': 'ItemList',
  '@id': `${url}#items`,
  url,
  numberOfItems: reviews.length,
  itemListOrder: 'https://schema.org/ItemListOrderDescending',
  itemListElement: reviews.map((review, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: formatReviewTitle(review),
    url: review.canonical,
    item: {
      '@type': 'ItemPage',
      '@id': ids.webPage(review.canonical),
      name: formatReviewTitle(review),
      url: review.canonical
    }
  }))
});

export const reviewsCollectionPageSchema = (
  input: ReviewsCollectionPageInput
): readonly GraphEntity[] => {
  const url = absoluteUrl(input.url);
  const list = input.items.length ? itemListSchema(url, input.items) : undefined;
  const rulesUrl = absoluteUrl(reviewsRulesUrl());
  return pageSchema(
    'CollectionPage',
    input,
    {
      isAccessibleForFree: true,
      publisher,
      about: shelkovoPlaceSchema(),
      publishingPrinciples: rulesUrl,
      significantLink: url !== rulesUrl ? rulesUrl : undefined,
      dateModified: input.items[0]?.publishedIso,
      hasPart: list?.itemListElement.map(({ item }) => ({ '@id': item['@id'] }))
    },
    list
  );
};

export const reviewPageSchema = (input: ReviewPageInput): readonly GraphEntity[] => {
  const { review } = input;
  const url = review.canonical;
  const reviewEntities = reviewEntitySchemas(review);
  const reviewBody = extractMarkdownText(review.body);
  const mentions = reviewMentionsSchema(review);
  return pageSchema(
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
      publisher,
      about: shelkovoPlaceSchema(),
      contentLocation: reviewLocationSchema(review),
      text: reviewBody,
      wordCount: reviewBody ? countWords(reviewBody) : undefined,
      mentions: mentions.length ? mentions : undefined,
      relatedLink: absoluteUrl(reviewsRulesUrl())
    },
    reviewEntities
  );
};
