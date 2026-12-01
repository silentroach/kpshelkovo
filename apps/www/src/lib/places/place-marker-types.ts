import type { PlaceOpeningHours } from './types';

export interface PlaceMarkerClosure {
  readonly initialClosed: boolean;
  readonly changes?: readonly PlaceMarkerClosureChange[];
  readonly openingHours?: PlaceOpeningHours;
}

export interface PlaceMarkerClosureChange {
  readonly at: number;
  readonly closed: boolean;
}

export interface PlaceMarkerState {
  readonly closure?: 'closed' | 'temporary';
  readonly closingTime?: string;
  readonly hasOpeningHours: boolean;
}
