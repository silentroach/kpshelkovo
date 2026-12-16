import { describe, expect, it } from 'vitest';

import { parseNumberField } from '../number-field';

describe('parseNumberField', () => {
  it('distinguishes a zero limit from a cleared field', () => {
    expect(parseNumberField('0')).toEqual({ kind: 'value', value: 0 });
    expect(parseNumberField(' \u00a0')).toEqual({ kind: 'empty' });
  });

  it.each(['1 200,5', '1\u00a0200.5', '1\u202f200,5'])('keeps %s in the field units', (text) => {
    expect(parseNumberField(text)).toEqual({ kind: 'value', value: 1200.5 });
  });

  it.each(['-1', '1,2.3', '0x10', '1e3', '100 ₽'])('rejects %s as a decimal limit', (text) => {
    expect(parseNumberField(text)).toEqual({ kind: 'invalid' });
  });
});
