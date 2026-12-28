import type { OfferPoint } from './offer-geometry-types';
import type { ParcelPosition } from './types';

export interface Segment {
  readonly start: OfferPoint;
  readonly end: OfferPoint;
}

export interface Road extends Segment {
  readonly asphalt: boolean;
}

export interface NormalOffset {
  readonly nx: number;
  readonly ny: number;
  readonly offset: number;
}

export interface SchemeAxis extends Segment {
  readonly cuts: readonly OfferPoint[];
}

export interface Frontage {
  readonly perimeterM: number;
  readonly roadM?: number;
  readonly asphaltM?: number;
  /** Visible axes, including transverse roads that do not establish frontage or access. */
  readonly roads: readonly Road[];
  readonly exit?: ParcelPosition;
  readonly walkApproach?: {
    readonly point: ParcelPosition;
    readonly extraM: number;
  };
}

export interface Stretch extends Segment {
  readonly road: Road;
  readonly lengthM: number;
}
