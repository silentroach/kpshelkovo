import { formatShortArea } from '@shelkovo/data/areas';
import { formatCurrency, formatNumberUnitRu } from '@shelkovo/format';

import type { BuySummary } from '@/components/buy/data/types';
import { formatParcelLabel } from '@/components/places/parcel-label';
import { parcelAreas } from '@/lib/parcels/areas';
import type { ParcelFeature, ParcelPart } from '@/lib/parcels/schema';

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

export const partName = (part: ParcelPart): string => formatShortArea(parcelAreas[part]);
export const featureName = (feature: ParcelFeature): string => features[feature];
export const numberLabel = ({ parcel }: Pick<BuySummary, 'parcel'>): string =>
  formatParcelLabel({
    code: parcel.code,
    aliases: parcel.aliases,
    multipleCadastralParcels: parcel.cadastralNumbers.length > 1
  });
export const money = (value?: number): string =>
  value === undefined ? '—' : formatCurrency(value);

export const boundary = (meters?: number) =>
  meters === undefined
    ? ''
    : meters > 0 && meters < 0.1
      ? '< 0,1 м'
      : formatNumberUnitRu(meters, 'м', { maximumFractionDigits: 1 });

export const distance = (meters?: number) => {
  if (meters === undefined) {
    return '';
  }
  if (meters === 0) {
    return '0 м';
  }
  if (meters < 10) {
    return '< 10 м';
  }
  return `≈ ${formatNumberUnitRu(Math.round(meters / 10) * 10, 'м')}`;
};

const metersPerMinute = 75;
export const walkingMinutes = (meters: number) => Math.max(1, Math.round(meters / metersPerMinute));

export const walkingDistance = (meters: number) =>
  `${distance(meters)} · ${meters < metersPerMinute ? '< 1' : walkingMinutes(meters)} мин`;

export function routesForDisplay({
  access,
  checkpoints: { open }
}: Pick<BuySummary, 'access' | 'checkpoints'>) {
  const walks = access?.walks ?? [];
  const barrier = walks.find((walk) => walk.category === 'closed-checkpoint');
  const shared =
    open &&
    walks.find(
      (walk) => walk.slug === open.slug && distance(walk.meters) === distance(open.meters)
    );
  return {
    shared,
    barrier,
    walks: walks.filter((walk) => walk !== shared && walk !== barrier)
  };
}

export const frontageAsphalt = (access: BuySummary['access']) => {
  if (access?.asphaltM === undefined) {
    return '';
  }
  if (!access.asphaltM) {
    return 'Нет';
  }
  const length = boundary(access.asphaltM);
  return access.roadM && access.asphaltM < access.roadM ? `Частично (${length})` : length;
};
