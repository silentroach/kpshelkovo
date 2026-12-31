import { buildImageObject } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';
import type { SchemaDoc } from '@shelkovo/seo';

import { buildEventJsonLd } from '@/lib/events/seo';
import { breadcrumbListSchema, ids } from '@/lib/json-ld';
import type { PageInput } from '@/lib/json-ld-types';

import { absoluteUrl } from '../site';
import type { NewsEvent, NewsPhoto } from './types';

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';

type AuthorInput = SchemaDoc | readonly SchemaDoc[] | undefined;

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

const galleryImages = (photos: readonly NewsPhoto[]) => {
  const images = new Map<string, SchemaDoc>();
  for (const { url, width, height, caption: markdown } of photos) {
    if (images.has(url)) {
      continue;
    }
    const caption = markdown ? extractMarkdownText(markdown) : undefined;
    images.set(url, buildImageObject({ id: url, url, width, height, caption }, ids));
  }
  return [...images.values()];
};

const articleSchema = (input: ArticleInput, image?: readonly SchemaDoc[]): readonly SchemaDoc[] => {
  const url = absoluteUrl(input.url);
  const docs: SchemaDoc[] = [
    {
      '@context': CONTEXT,
      '@type': input.type,
      headline: input.name,
      name: input.name,
      description: input.description,
      url,
      mainEntityOfPage: url,
      inLanguage: LANG,
      datePublished: input.datePublished || undefined,
      dateModified: input.dateModified || undefined,
      image,
      author: input.author
    }
  ];

  if (input.breadcrumbs?.length) {
    docs.push(breadcrumbListSchema(input.breadcrumbs));
  }

  return docs;
};

export const newsArticleSchema = (input: NewsArticleInput): readonly SchemaDoc[] => {
  const events = (input.events ?? []).map((event) => buildEventJsonLd(event, absoluteUrl('/')));

  const image = input.photos?.length ? galleryImages(input.photos) : undefined;
  return [...articleSchema({ ...input, type: 'NewsArticle' }, image), ...events];
};

export const techArticleSchema = (input: TechArticleInput): readonly SchemaDoc[] =>
  articleSchema({ ...input, type: 'TechArticle' });
