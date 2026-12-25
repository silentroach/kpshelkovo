import type { OwnershipParcel, OwnershipSelection } from '@shelkovo/api-contracts/ownership';

export type ParcelRecord = Extract<OwnershipParcel, { parts: unknown }>;

export interface ParcelChoice {
  readonly code: string;
  readonly version?: string;
  readonly cadastralNumber?: string;
}

export interface SubmissionChoices {
  readonly parcels?: readonly OwnershipSelection[];
  readonly settlements?: readonly string[];
}

export interface RequestTarget {
  readonly settlementId: string;
  readonly parcel?: {
    readonly code: string;
    readonly cadastralNumber: string;
  };
}
