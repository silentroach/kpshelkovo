import type { GraphEntity } from '@jdevalk/seo-graph-core';

import type { BreadcrumbItem } from './breadcrumbs';

export interface PageLink {
  readonly name: string;
  readonly url: string;
}

export type PageEntity = GraphEntity & { readonly '@id': string };

export type ListEntry =
  | { readonly name: string; readonly url?: string; readonly entity?: never }
  | {
      readonly entity: GraphEntity;
      readonly name?: never;
      readonly url?: never;
    };

export interface PageInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly breadcrumbs?: readonly BreadcrumbItem[];
}

export interface CollectionPageInput extends PageInput {
  readonly items?: readonly ListEntry[];
}

export interface PlacePageInput extends PageInput {
  readonly address?: string;
  readonly keywords?: string;
  readonly sameAs?: string | readonly string[];
  readonly coordinates?: { readonly lat: number; readonly lng: number };
}
