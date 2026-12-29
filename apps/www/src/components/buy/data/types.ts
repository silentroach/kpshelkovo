import type * as z from 'zod/mini';

import type { ForestScheme } from '@/lib/parcels/forest-types';
import type { buildParcelCatalog } from '@/lib/parcels/offer-catalog';
import type { Parcel } from '@/lib/parcels/types';

import type { detailSchema } from './detail-schema';
import type { buySnapshotSchema } from './summary-schema';

export type BuySnapshot = z.output<typeof buySnapshotSchema>;
export type BuyDetail = z.output<typeof detailSchema>;

type Catalog = ReturnType<typeof buildParcelCatalog>;
type Position = Catalog['offers'][number];
type Card = Catalog['cards'][number];

type Scheme = Card['scheme'];
type Neighbor = Pick<Scheme['neighbors'][number], 'code' | 'rings' | 'status'> & {
  readonly available?: boolean;
  readonly wooded?: boolean;
};

export interface ParcelCard {
  readonly access?: Omit<Card['access'], 'roadM' | 'asphaltM'> & {
    readonly roadM?: number;
    readonly asphaltM?: number;
  };
  readonly checkpoints: Partial<Card['checkpoints']>;
  readonly scheme: Omit<Scheme, 'forest' | 'neighbors' | 'roads' | 'surroundings'> & {
    readonly forest?: ForestScheme;
    readonly surroundings?: readonly Neighbor[];
    readonly roads?: Scheme['roads'];
    readonly neighbors: readonly Neighbor[];
  };
  readonly parcel: Pick<Parcel, 'code' | 'aliases' | 'part' | 'features' | 'areaM2' | 'status'> & {
    readonly cadastralNumbers: readonly string[];
  };
}

export interface BuyRow extends ParcelCard, Pick<Position, 'offer' | 'unitPrice'> {
  readonly similarCodes?: readonly string[];
  readonly comparison?: Position['comparison'];
}

export interface BuySummary extends Omit<BuyRow, 'offer' | 'scheme'> {
  readonly offer:
    | Extract<Position['offer'], { source: 'private' }>
    | Omit<Extract<Position['offer'], { source: 'developer' }>, 'history'>;
  readonly scheme: Pick<Position['scheme'], 'rings' | 'sharedBoundaryM' | 'soldCount'> & {
    readonly neighborCount: number;
  };
}
