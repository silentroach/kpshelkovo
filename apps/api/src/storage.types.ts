export interface Storage {
  readonly check: () => Promise<void>;
  readonly close: () => Promise<void>;
}
