import { buildWebPage, type IdFactory } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';
import type { SchemaDoc } from '@shelkovo/seo';

import { breadcrumbListSchema, siteSchema } from '@/lib/json-ld';
import type { BreadcrumbLink } from '@/lib/json-ld-types';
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

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';

interface ReviewsCollectionPageInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly items: readonly Review[];
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}

interface ReviewPageInput {
  readonly review: Review;
  readonly description: string;
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}

const placeId = (): string => `${absoluteUrl('/815/compare/settlements/shelkovo/')}#place`;

const shelkovoPlaceSchema = (): SchemaDoc => ({
  '@type': 'Place',
  '@id': placeId(),
  name: 'КП Шелково',
  alternateName: ['Шелково', 'Шелково Эко Клаб'],
  url: 'https://kpshelkovo.ru/',
  address: 'Московская область, городской округ Ступино'
});

const reviewLocationSchema = (review: Review): SchemaDoc => ({
  '@type': 'Place',
  name: formatReviewArea(review.area),
  containedInPlace: { '@id': placeId() }
});

const reviewAuthorSchema = (review: Review): SchemaDoc => ({
  '@type': 'Person',
  name: review.author ?? REVIEW_AUTHOR_FALLBACK
});

const REVIEW_MENTION_SCHEMA_TYPES = {
  person: 'Person',
  place: 'Place'
} as const satisfies Readonly<Record<EntityMentionType, 'Person' | 'Place'>>;

const reviewMentionsSchema = (review: Review): readonly SchemaDoc[] =>
  review.mentions.map((mention) => ({
    '@type': REVIEW_MENTION_SCHEMA_TYPES[mention.type],
    name: mention.label,
    url: absoluteUrl(mention.htmlUrl)
  }));

const countWords = (text: string): number => text.split(/\s+/u).length;

const reviewedOrganizationSchema = (type: ReviewOrganizationAspectType): SchemaDoc => ({
  '@type': 'Organization',
  name: REVIEW_ASPECT_ORGANIZATIONS[type].name
});

const reviewEntitySchemas = (
  review: Review,
  { ids, publisher }: ReturnType<typeof siteSchema>
): readonly SchemaDoc[] => {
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

const itemListSchema = (url: string, reviews: readonly Review[], ids: IdFactory) => ({
  '@context': CONTEXT,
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
): readonly SchemaDoc[] => {
  const url = absoluteUrl(input.url);
  const { website, publisher, ids } = siteSchema();
  const list = input.items.length ? itemListSchema(url, input.items, ids) : undefined;
  const breadcrumb = input.breadcrumbs?.length
    ? breadcrumbListSchema(input.breadcrumbs)
    : undefined;
  const rulesUrl = absoluteUrl(reviewsRulesUrl());
  const docs: SchemaDoc[] = [
    {
      '@context': CONTEXT,
      ...buildWebPage(
        {
          name: input.name,
          description: input.description,
          url,
          inLanguage: LANG,
          isAccessibleForFree: true,
          isPartOf: website
        },
        ids,
        'CollectionPage'
      ),
      publisher,
      about: shelkovoPlaceSchema(),
      publishingPrinciples: rulesUrl,
      significantLink: url !== rulesUrl ? rulesUrl : undefined,
      dateModified: input.items[0]?.publishedIso,
      mainEntity: list ? { '@id': list['@id'] } : undefined,
      hasPart: list?.itemListElement.map(({ item }) => ({ '@id': item['@id'] })),
      breadcrumb: breadcrumb ? { '@id': breadcrumb['@id'] } : undefined
    }
  ];

  if (list) {
    docs.push(list);
  }
  if (breadcrumb) {
    docs.push(breadcrumb);
  }

  return docs;
};

export const reviewPageSchema = (input: ReviewPageInput): readonly SchemaDoc[] => {
  const { review } = input;
  const url = review.canonical;
  const site = siteSchema();
  const reviewEntities = reviewEntitySchemas(review, site);
  const reviewBody = extractMarkdownText(review.body);
  const mentions = reviewMentionsSchema(review);
  const breadcrumb = input.breadcrumbs?.length
    ? breadcrumbListSchema(input.breadcrumbs)
    : undefined;
  const docs: SchemaDoc[] = [
    {
      '@context': CONTEXT,
      '@type': 'ItemPage',
      '@id': site.ids.webPage(url),
      potentialAction: [{ '@type': 'ReadAction', target: [url] }],
      name: formatReviewTitle(review),
      description: input.description,
      url,
      identifier: review.id,
      datePublished: review.publishedIso,
      author: reviewAuthorSchema(review),
      inLanguage: LANG,
      isAccessibleForFree: true,
      isPartOf: site.website,
      publisher: site.publisher,
      about: shelkovoPlaceSchema(),
      contentLocation: reviewLocationSchema(review),
      text: reviewBody,
      wordCount: reviewBody ? countWords(reviewBody) : undefined,
      mainEntity: reviewEntities.length
        ? reviewEntities.map((entity) => ({ '@id': entity['@id'] }))
        : undefined,
      mentions: mentions.length ? mentions : undefined,
      relatedLink: absoluteUrl(reviewsRulesUrl()),
      breadcrumb: breadcrumb ? { '@id': breadcrumb['@id'] } : undefined
    },
    ...reviewEntities.map((entity) => ({
      '@context': CONTEXT,
      ...entity
    }))
  ];

  if (breadcrumb) {
    docs.push(breadcrumb);
  }

  return docs;
};
