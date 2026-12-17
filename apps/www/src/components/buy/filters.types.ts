import type { ParcelFeature, ParcelPart } from '@/lib/parcels/schema';

import type { choices, sorts } from './filters';
import type { BuySummary } from './types';

export type Sort = (typeof sorts)[number][0];
export type Bound = 'priceFrom' | 'priceTo' | 'areaFrom' | 'areaTo' | 'unitTo';

export type Filters = Record<Bound, string> & {
  -readonly [K in keyof typeof choices]: (typeof choices)[K][number][0];
} & {
  q: string;
  parts: ParcelPart[];
  features: ParcelFeature[];
  deal: boolean;
  resale: boolean;
  sort: Sort;
};

export interface FilterProps {
  readonly rows: readonly BuySummary[];
  filters: Filters;
  readonly count: number;
  readonly onreset: () => void;
}

export interface Selection {
  readonly rows: readonly BuySummary[];
  readonly nearest?: BuySummary;
  readonly excess?: number;
}
