export type NumberFieldProps =
  | {
      readonly id: string;
      readonly range?: false;
      readonly label: string;
      readonly unit: string;
      readonly prefix?: 'от' | 'до';
      readonly ariaLabel?: string;
    }
  | {
      readonly id: string;
      readonly range: true;
      readonly prefix: 'от' | 'до';
      readonly ariaLabel: string;
    };

export type NumberFieldValue =
  | { readonly kind: 'empty' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'value'; readonly value: number };
