import type { BuySummary } from '@/components/buy/data/types';
import type { ParcelFeature, ParcelPart } from '@/lib/parcels/schema';

import type { offerTypes, sortGroups } from './filters';

type SortKey = (typeof sortGroups)[number]['options'][number][0];
export type Sort = SortKey | `-${SortKey}`;
export type Bound = 'priceFrom' | 'priceTo' | 'areaFrom' | 'areaTo' | 'unitTo';

export type Filters = Record<Bound, string> & {
  type: (typeof offerTypes)[number][0];
  p: string;
  q: string;
  parts: ParcelPart[];
  features: ParcelFeature[];
  deal: boolean;
  resale: boolean;
  asphalt: boolean;
  paved: boolean;
  sort: Sort;
};

export interface FilterProps {
  readonly part?: ParcelPart;
  readonly phone?: boolean;
  readonly draft?: boolean;
  onlyFavorites?: boolean;
  readonly onedit?: (event: MouseEvent) => void;
  readonly features: readonly ParcelFeature[];
  readonly rows: readonly BuySummary[];
  filters: Filters;
  readonly count: number;
  readonly narrowed?: boolean;
  readonly onreset: () => void;
}

export interface Selection {
  readonly rows: readonly BuySummary[];
  readonly error?: string;
}
