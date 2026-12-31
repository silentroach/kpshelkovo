import { buildImageObject, deduplicateByGraphId, type GraphEntity } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';

import { buildEventJsonLd } from '@/lib/events/seo';
import { ids, pageSchema, publisherRef, schemaLanguage } from '@/lib/json-ld';
import type { PageInput } from '@/lib/json-ld-types';

import { absoluteUrl } from '../site';
import type { NewsEvent, NewsPhoto } from './types';

type AuthorInput = GraphEntity | readonly GraphEntity[] | undefined;

interface ArticleInput extends PageInput {
  readonly type: 'NewsArticle' | 'TechArticle';
  readonly datePublished?: string;
  readonly dateModified?: string;
  readonly author?: AuthorInput;
}

export interface NewsArticleInput extends Omit<ArticleInput, 'type'> {
  readonly photos?: readonly NewsPhoto[];
  readonly events?: readonly NewsEvent[];
}

export interface TechArticleInput extends Omit<ArticleInput, 'type'> {}

const galleryImages = (photos: readonly NewsPhoto[]) =>
  deduplicateByGraphId(
    photos.map(({ url, width, height, caption: markdown }) => {
      const caption = markdown ? extractMarkdownText(markdown) : undefined;
      return buildImageObject({ id: url, url, width, height, caption }, ids);
    })
  );

const articleSchema = (
  input: ArticleInput,
  image?: readonly GraphEntity[]
): readonly GraphEntity[] => {
  const url = absoluteUrl(input.url);
  const page = { '@id': ids.webPage(url) };
  const article = {
    '@type': input.type,
    '@id': ids.article(url),
    headline: input.name,
    name: input.name,
    description: input.description,
    url,
    mainEntityOfPage: page,
    isPartOf: page,
    publisher: publisherRef,
    inLanguage: schemaLanguage,
    datePublished: input.datePublished || undefined,
    dateModified: input.dateModified || undefined,
    image,
    author: input.author
  };
  return pageSchema('WebPage', input, {}, article);
};

export const newsArticleSchema = (input: NewsArticleInput): readonly GraphEntity[] => {
  const events = (input.events ?? []).map((event) => buildEventJsonLd(event, absoluteUrl('/')));

  const image = input.photos?.length ? galleryImages(input.photos) : undefined;
  return [...articleSchema({ ...input, type: 'NewsArticle' }, image), ...events];
};

export const techArticleSchema = (input: TechArticleInput): readonly GraphEntity[] =>
  articleSchema({ ...input, type: 'TechArticle' });
