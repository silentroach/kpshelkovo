import type { ParcelPosition } from './types';

/** East and north in metres, with a common origin for the entire dataset. */
export type OfferPoint = readonly [east: number, north: number];

export interface OfferNeighbor {
  readonly code: string;
  readonly lengthM: number;
}

export interface OfferGeometry {
  /** Unshifted longitude and latitude for distance calculations. */
  readonly label: ParcelPosition;
  readonly labelM: OfferPoint;
  /** Closed rings of the union, including holes (even-odd fill). */
  readonly rings: readonly (readonly OfferPoint[])[];
  readonly sides: readonly {
    readonly start: OfferPoint;
    readonly end: OfferPoint;
    readonly lengthM: number;
  }[];
  readonly neighbors: readonly OfferNeighbor[];
  /** Union of shared intervals, before rounding. */
  readonly sharedBoundaryM: number;
}

export interface BoundaryEdge {
  readonly code: string;
  readonly start: OfferPoint;
  readonly end: OfferPoint;
  readonly length: number;
  readonly minX: number;
  readonly maxX: number;
  readonly contacts: Map<string, Interval[]>;
}

export type Interval = readonly [start: number, end: number];
