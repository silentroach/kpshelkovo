import { formatNumberUnitRu } from '@shelkovo/format';

import { defaultFilters, selectRows } from '@/components/buy/catalog/filters';
import { compactPrice, overview } from '@/components/buy/catalog/overview';
import type { BuySummary } from '@/components/buy/data/types';
import { featureName, numberLabel } from '@/components/buy/format';
import { withHomeBreadcrumbs } from '@/lib/breadcrumbs';
import { collectionPageSchema } from '@/lib/json-ld';
import { parcelPartName } from '@/lib/parcels/designation';
import { offerPath } from '@/lib/parcels/offer-path';
import { areaCatalogs, buyPath } from '@/lib/parcels/public-surface';
import { absoluteUrl } from '@/lib/site';

export const offerSchema = (row: BuySummary) => {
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
    url: absoluteUrl(offerPath(parcel.code)),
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

export function catalogPage(rows: readonly BuySummary[], catalog?: (typeof areaCatalogs)[number]) {
  const path = catalog?.path ?? buyPath;
  const name = catalog?.name ?? 'Шелково';
  const heading = `Купить участок в ${name}`;
  const local = catalog ? rows.filter(({ parcel }) => parcel.part === catalog.part) : rows;
  const { snippet, minimum } = overview(local);
  const title = `${heading}${minimum ? ` от ${compactPrice(minimum)}` : ''} — Шелково Онлайн`;
  const description = `${name}: ${snippet}. ${local.length ? 'Сравните цены, площади и расположение участков на карте.' : 'Посмотрите карту и предложения в других частях посёлка.'}`;
  const breadcrumbs = withHomeBreadcrumbs([
    { label: 'Участки в продаже', href: catalog ? buyPath : undefined },
    ...(catalog ? [{ label: name }] : [])
  ]);
  const schema = collectionPageSchema({
    name: heading,
    description,
    url: path,
    breadcrumbs,
    items: buyListEntries(local)
  });
  return {
    title,
    searchTitle: catalog
      ? `Участки в ${name}: цены и наличие`
      : 'Участки в продаже в Шелково: цены и наличие',
    description,
    snippet,
    path,
    breadcrumbs,
    schema
  };
}
