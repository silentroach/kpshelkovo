import type { Segment } from './frontage-types';
import type { OfferGeometry } from './offer-geometry-types';

export interface ForestContact extends Segment {
  readonly side: number;
  readonly lengthM: number;
}

export interface ForestScheme {
  readonly rings: OfferGeometry['rings'];
  readonly contacts: readonly ForestContact[];
}
