export const AREAS = ['river', 'forest', 'park', 'village'] as const;
export type Area = (typeof AREAS)[number];

const SHORT_AREA_LABELS: Readonly<Record<Area, string>> = {
  river: 'Ривер',
  forest: 'Форест',
  park: 'Парк',
  village: 'Вилладж'
};

export const formatShortArea = (area: Area): string => SHORT_AREA_LABELS[area];
export const formatArea = (area: Area): string => `Шелково ${formatShortArea(area)}`;
