import type { buildParcelOfferCatalog } from '@/lib/parcels/offer-catalog';
import type { ParcelOffer } from '@/lib/parcels/offer-types';
import type { Parcel } from '@/lib/parcels/types';

type Position = ReturnType<typeof buildParcelOfferCatalog>[number];

export interface BuyRow extends Omit<Position, 'parcel'> {
  readonly parcel: Pick<Parcel, 'code' | 'aliases' | 'part' | 'features' | 'areaM2'> & {
    readonly cadastralNumbers: readonly string[];
  };
}

export interface BuySummary extends Omit<BuyRow, 'offer' | 'scheme'> {
  readonly offer:
    | Extract<ParcelOffer, { source: 'private' }>
    | Omit<Extract<ParcelOffer, { source: 'developer' }>, 'history'>;
  readonly scheme: Pick<Position['scheme'], 'rings' | 'sharedBoundaryM' | 'soldCount'> & {
    readonly neighborCount: number;
  };
}
