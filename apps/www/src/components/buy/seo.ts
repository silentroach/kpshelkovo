import { formatNumberUnitRu } from '@shelkovo/format';

import { parcelPartName } from '@/lib/parcels/designation';

import { defaultFilters, selectRows } from './filters';
import { featureName, numberLabel } from './format';
import type { BuySummary } from './types';

const offerSchema = (row: BuySummary) => {
  const { parcel, offer } = row;
  const details = parcel.features.map(featureName);
  if (parcel.areaM2) {
    details.unshift(formatNumberUnitRu(parcel.areaM2 / 100, 'сот.', { maximumFractionDigits: 2 }));
  }
  if (offer.house?.areaM2) {
    details.push(`Дом ${formatNumberUnitRu(offer.house.areaM2, 'м²')}`);
  }
  if (offer.source === 'private') {
    details.push('Частное объявление');
  } else if (offer.secondarySale) {
    details.push('Вторичная продажа');
  }

  return {
    '@type': 'Offer',
    identifier: parcel.code,
    name: `Участок ${numberLabel(row)}${offer.house ? ' с домом' : ''}, ${parcelPartName(parcel.code)}`,
    description: details.join(' · ') || undefined,
    price: offer.price,
    priceCurrency: 'RUB',
    availability:
      offer.source === 'developer' && offer.status === 'reserved'
        ? 'https://schema.org/Reserved'
        : undefined
  };
};

export const buyListEntries = (rows: readonly BuySummary[]) =>
  selectRows(rows, defaultFilters()).rows.map((row) => ({ entity: offerSchema(row) }));
