import type * as z from 'zod/mini';

import type { buildParcelOfferCatalog } from '@/lib/parcels/offer-catalog';
import type { ParcelOffer } from '@/lib/parcels/offer-types';
import type { Parcel } from '@/lib/parcels/types';

import type { detailSchema } from './detail-schema';
import type { buySnapshotSchema } from './summary-schema';

export type BuySnapshot = z.output<typeof buySnapshotSchema>;
export type BuyDetail = z.output<typeof detailSchema>;

type Position = ReturnType<typeof buildParcelOfferCatalog>[number];

type Scheme = Position['scheme'];
type Neighbor = Pick<Scheme['neighbors'][number], 'code' | 'rings' | 'status'>;

export interface BuyRow extends Omit<Position, 'parcel' | 'scheme' | 'checkpoints' | 'comparison'> {
  readonly comparison?: Position['comparison'];
  readonly checkpoints: Partial<Position['checkpoints']>;
  readonly scheme: Omit<Scheme, 'neighbors'> & {
    readonly neighbors: readonly Neighbor[];
  };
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
