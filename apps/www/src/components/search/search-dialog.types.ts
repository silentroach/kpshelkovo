import type { SearchClient, SearchResult } from '@/lib/search/client.types';

export interface SearchDialogProps {
  readonly client?: SearchClient;
  readonly initialQuery?: string;
  readonly openResult?: (link: HTMLAnchorElement, query: string) => void;
}

export interface SearchExcerptSegment {
  readonly breakBefore?: boolean;
  readonly highlighted: boolean;
  readonly text: string;
}

export interface SearchDialogResultRow {
  readonly contextTitle?: string;
  readonly excerptHtml?: string;
  readonly result: SearchResult;
  readonly url: string;
}
