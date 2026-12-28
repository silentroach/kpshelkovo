import { formatShortArea } from '@shelkovo/data/areas';
import { formatCurrency } from '@shelkovo/format';

import { formatParcelLabel } from '@/components/places/parcel-label';
import type { ParcelFeature, ParcelPart } from '@/lib/parcels/schema';

import type { BuySummary } from './types';

const areas = { shr: 'river', shv: 'village', shf: 'forest', shp: 'park' } as const;
const features: Record<ParcelFeature, string> = {
  forest_view: 'С видом на лес',
  forest_border: 'На границе с лесом',
  trees: 'С деревьями',
  meadow: 'Луговой',
  forest_plot: 'Лесной',
  forest_access: 'С выходом в лес',
  river_access: 'С выходом к реке',
  near_river: 'У реки',
  near_forest: 'У леса',
  beach: 'С пляжем',
  pond: 'С прудом',
  near_park: 'Рядом с парком',
  forest_park: 'В лесном парке'
};

export const partName = (part: ParcelPart): string => formatShortArea(areas[part]);
export const featureName = (feature: ParcelFeature): string => features[feature];
export const numberLabel = ({ parcel }: Pick<BuySummary, 'parcel'>): string =>
  formatParcelLabel({
    code: parcel.code,
    aliases: parcel.aliases,
    multipleCadastralParcels: parcel.cadastralNumbers.length > 1
  });
export const money = (value?: number): string =>
  value === undefined ? '—' : formatCurrency(value);
