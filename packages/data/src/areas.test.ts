import { formatArea, formatShortArea } from '@shelkovo/data/areas';
import { describe, expect, it } from 'vitest';

const areaLabels = [
  ['river', 'Шелково Ривер'],
  ['forest', 'Шелково Форест'],
  ['park', 'Шелково Парк'],
  ['village', 'Шелково Вилладж']
] as const;

describe('formatArea', () => {
  it.each(areaLabels)('formats %s as a stable public label from GLOSSARY.md', (area, label) => {
    expect(formatArea(area)).toBe(label);
  });
});

describe('formatShortArea', () => {
  it.each([
    ['river', 'Ривер'],
    ['forest', 'Форест'],
    ['park', 'Парк'],
    ['village', 'Вилладж']
  ] as const)('formats %s without the settlement group prefix', (area, label) => {
    expect(formatShortArea(area)).toBe(label);
  });
});
