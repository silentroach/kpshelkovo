export interface RemovableChipProps {
  readonly label: string;
  /** Действие и объект, включая видимую подпись. */
  readonly ariaLabel: string;
  readonly value: string;
  readonly hidden?: boolean;
}
