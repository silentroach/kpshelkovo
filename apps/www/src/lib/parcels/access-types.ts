import type { EditorialPosition } from '@/lib/geometry/editorial-types';

import type { CheckpointDistance } from './offer-types';

export interface WalkingTarget {
  readonly slug: string;
  readonly name: string;
  readonly category: string;
  readonly point: EditorialPosition;
  readonly extraM: number;
}

export interface Walk {
  readonly slug: string;
  readonly name: string;
  readonly category: string;
  readonly meters: number;
}

export interface ParcelAccess {
  readonly open?: CheckpointDistance;
  readonly closed?: CheckpointDistance;
  readonly fullyPaved: boolean;
  readonly walks: readonly Walk[];
}
