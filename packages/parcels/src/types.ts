import type { RawParcel } from './raw-schema.ts';

export interface SavedParcel {
  readonly path: string;
  readonly data: RawParcel;
  readonly body: string;
}
