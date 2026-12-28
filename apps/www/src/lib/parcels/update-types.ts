import type { SavedParcel } from '@shelkovo/parcels/read';

import type { PublicationBinding } from './publication-types.ts';
import type { RawParcel } from './raw-schema.ts';
import type { RawNspdFeature, ParcelMatches } from './source-schemas.ts';
import type { MappedGenplanPlot, MappedGenplanSnapshot } from './source-types.ts';

export type RawOfferFields = Pick<RawParcel, 'secondary_sale' | 'house'>;

export interface ParcelCandidate {
  readonly cadastralNumber: string;
  readonly feature: RawNspdFeature;
  readonly parts?: readonly RawNspdFeature[];
  readonly plots: readonly MappedGenplanPlot[];
  readonly match?: ParcelMatches['matches'][number];
}

export interface ParcelResolution {
  readonly candidates: readonly ParcelCandidate[];
  readonly unresolved: readonly string[];
  readonly conflicts: readonly string[];
}

export type { SavedParcel };
export type ParcelChange = SavedParcel;

export interface ParcelUpdate {
  readonly bindings: readonly PublicationBinding[];
  readonly records: readonly ParcelChange[];
  readonly added: readonly string[];
  readonly deleted: readonly string[];
  readonly renamed: readonly string[];
  readonly geometryChanged: readonly string[];
  readonly detailsChanged: readonly string[];
  readonly unresolved: readonly string[];
  readonly conflicts: readonly string[];
  readonly genplans: readonly MappedGenplanSnapshot[];
}
