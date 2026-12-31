import type { SchemaDoc } from '@shelkovo/seo';

export interface PageLink {
  readonly name: string;
  readonly url: string;
}

export type BreadcrumbLink = PageLink;

export type PageEntity = SchemaDoc & { readonly '@id': string };

export type ListEntry =
  | { readonly name: string; readonly url?: string; readonly entity?: never }
  | {
      readonly entity: SchemaDoc & { readonly '@type': string };
      readonly name?: never;
      readonly url?: never;
    };

export interface PageInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}

export interface CollectionPageInput extends PageInput {
  readonly items?: readonly ListEntry[];
}
