import type { SchemaDoc } from '@shelkovo/seo';

export interface BreadcrumbLink {
  readonly name: string;
  readonly url: string;
}

export type ListEntry =
  | { readonly name: string; readonly url?: string; readonly entity?: never }
  | {
      readonly entity: SchemaDoc & { readonly '@type': string };
      readonly name?: never;
      readonly url?: never;
    };

export interface CollectionPageInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly items?: readonly ListEntry[];
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}
