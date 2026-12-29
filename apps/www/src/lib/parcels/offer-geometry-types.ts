import type { ParcelPosition } from './types';

/** East and north in metres, with a common origin for the entire dataset. */
export type OfferPoint = readonly [east: number, north: number];

export interface MeasuredSide {
  readonly start: OfferPoint;
  readonly end: OfferPoint;
  readonly lengthM: number;
}

export interface OpenSide extends MeasuredSide {
  /** Sign of the outward normal relative to a left turn. */
  readonly outward: number;
}

export interface OpenStretch extends OpenSide {
  readonly side: number;
}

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
  /** Unshared stretches in traversal order, grouped by exterior ring. */
  readonly openRings: readonly (readonly OpenStretch[])[];
  readonly sides: readonly MeasuredSide[];
  readonly neighbors: readonly OfferNeighbor[];
  /** Union of shared intervals, before rounding. */
  readonly sharedBoundaryM: number;
}

export interface BoundaryEdge extends MeasuredSide {
  readonly code: string;
  readonly minX: number;
  readonly maxX: number;
  readonly contacts: Map<string, Interval[]>;
}

export type Interval = readonly [start: number, end: number];
