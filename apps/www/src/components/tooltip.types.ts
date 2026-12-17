export interface TooltipProps {
  /** The slotted trigger references this ID with aria-describedby. */
  readonly id: string;
  readonly text: string;
  readonly context?: string;
  readonly openOnClick?: boolean;
}
