import type { Place } from '@/lib/places/types';

import type { ParcelListing } from './listing-types';
import type { Parcel, ParcelPriceObservation } from './types';

export type ParcelOffer =
  | {
      readonly source: 'private';
      readonly price: number;
      readonly url: string;
      readonly publishedOn: string;
      readonly house?: ParcelListing['house'];
    }
  | {
      readonly source: 'developer';
      readonly status: 'available' | 'reserved';
      readonly price: number;
      readonly house?: Parcel['house'];
      readonly secondarySale?: true;
      /** Только последняя непрерывная серия сопоставимых цен генплана. */
      readonly history: readonly ParcelPriceObservation[];
      readonly lastChange?: {
        readonly previousOn: string;
        readonly amount: number;
        readonly percent: number;
      };
    };

export interface OfferPosition {
  readonly parcel: Parcel;
  readonly offer: ParcelOffer;
  /** Рубли за сотку земли без дома, до округления. */
  readonly unitPrice?: number;
}

export interface PricedLand extends OfferPosition {
  readonly unitPrice: number;
  readonly parcel: Parcel & { readonly areaM2: number };
}

export interface OfferComparison {
  readonly codes: readonly string[];
  readonly median: number;
  readonly difference: number;
  readonly percent: number;
}

export type CheckpointPlace = Pick<
  Place,
  'slug' | 'name' | 'coordinates' | 'status' | 'availability'
>;

export interface CheckpointDistance {
  readonly asphaltM?: number;
  readonly gravelM?: number;
  readonly slug: string;
  readonly name: string;
  readonly meters: number;
}
