import { parseNumberInputRu } from '@shelkovo/format';

import type { NumberFieldValue } from './number-field.types';

export function parseNumberField(text: string): NumberFieldValue {
  if (!text.trim()) return { kind: 'empty' };

  // Number() внутри parseNumberInputRu принимает и записи вроде 0x10 и 1e3.
  if (/[^\d\s.,]/u.test(text)) return { kind: 'invalid' };

  const value = parseNumberInputRu(text);
  return value === undefined ? { kind: 'invalid' } : { kind: 'value', value };
}
