export interface NumberFieldProps {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly prefix?: 'от' | 'до';
  readonly ariaLabel?: string;
}

export type NumberFieldValue =
  | { readonly kind: 'empty' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'value'; readonly value: number };
