import type { EditorialPosition } from '@/lib/geometry/editorial-types';

export type Direction = 'both' | 'forward' | 'reverse' | 'none';

export interface End {
  readonly id: string;
  readonly point: EditorialPosition;
}

export interface Segment {
  readonly start: End;
  readonly end: End;
  readonly asphalt: boolean;
  readonly drive: Direction;
  readonly walk: Direction;
}

export interface Location {
  readonly segment: Segment;
  readonly fraction: number;
}

export interface Route {
  readonly meters: number;
  readonly asphaltM: number;
}

export interface Step extends Route {
  readonly id: string;
}
