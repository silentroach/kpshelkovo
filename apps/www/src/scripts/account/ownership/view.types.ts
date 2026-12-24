import type {
  OwnershipList,
  OwnershipParcel,
  OwnershipRequest,
  OwnershipResults,
  OwnershipSelection,
  OwnershipSubmission
} from '@shelkovo/api-contracts/ownership';

// В строгих вариантах API отсутствующее поле не объявлено даже как optional.
type OptionalKey<T, K extends string> =
  T extends Record<K, unknown> ? T : T & { readonly [P in K]?: never };

export type Parcel = OptionalKey<OwnershipParcel, 'parts'>;
export type Selection = OptionalKey<OwnershipSelection, 'cadastralNumber'>;
export type Target = OptionalKey<OwnershipRequest['target'], 'code'>;
export type Submission = OptionalKey<OwnershipSubmission, 'parcels'>;
export type Submit = (input: Submission) => void;
export type Close = (number: string, action: 'cancel' | 'unlink') => void;
export type LookupParcel = (code: string, signal: AbortSignal) => Promise<Parcel | undefined>;
export type OwnershipFeedback =
  | string
  | {
      readonly input: Submission;
      readonly results: OwnershipResults;
      readonly previous: OwnershipList;
    };

export interface Row<T> {
  readonly element: HTMLElement;
  readonly field: HTMLInputElement | HTMLSelectElement;
  readonly selected: () => readonly T[];
  readonly sync?: (choices: ReadonlyMap<string, T>) => void;
  readonly dispose?: () => void;
}
