import { count, formatCurrency, formatNumberRu, pluralize } from '@shelkovo/format';

import type { BuySummary } from '@/components/buy/data/types';

const inMillions = (price: number): boolean => price >= 1_000_000 && price % 1_000 === 0;

export const compactPrice = (price: number): string =>
  inMillions(price) ? `${formatNumberRu(price / 1_000_000)} млн ₽` : formatCurrency(price);

const priceRange = (low: number, high: number): string => {
  if (low >= 1_000_000) {
    const millions = (price: number) =>
      formatNumberRu(price / 1_000_000, { maximumFractionDigits: 1 });
    const from = millions(low);
    const to = millions(high);
    return from === to ? `около ${from} млн ₽` : `от ${from} до ${to} млн ₽`;
  }
  return `от ${formatNumberRu(low)} до ${formatCurrency(high)}`;
};

export const overview = (rows: readonly BuySummary[]) => {
  const free = rows.filter(
    ({ offer }) => offer.source === 'private' || offer.status === 'available'
  );
  const total = rows.length;
  if (!free.length) {
    const booked = pluralize(total, [
      `${total} участок забронирован`,
      total === 2 ? 'Оба участка забронированы' : `Все ${total} участка забронированы`,
      `Все ${total} участков забронированы`
    ]);
    return {
      total,
      minimum: undefined,
      snippet: total ? booked : 'Сейчас нет предложений',
      summary: total ? `${booked}.` : 'В каталоге пока нет предложений.',
      startingPrice: total ? 'Всё забронировано' : ''
    } as const;
  }
  const land = free.filter(({ offer }) => !offer.house);
  const offers = land.length ? land : free;
  const prices = offers.map(({ offer }) => offer.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const amount = compactPrice(low);
  const quantity = count(offers.length, [
    'свободный участок',
    'свободных участка',
    'свободных участков'
  ]);
  const price =
    low === high ? `${offers.length === 1 ? 'за' : 'по'} ${amount}` : priceRange(low, high);
  const area = offers.length === 1 ? offers[0]?.parcel.areaM2 : undefined;
  const size = area ? ` (${formatNumberRu(area / 100)} сот.)` : '';
  const snippet = `${quantity}${land.length ? '' : ' с домом'}${size} ${price}`;
  const units = land.flatMap(({ unitPrice }) => (unitPrice === undefined ? [] : [unitPrice]));
  const unit = units.length ? formatCurrency(Math.min(...units)) : '';
  const heading = `В каталоге ${count(total, ['предложение', 'предложения', 'предложений'])}.`;
  let summary = `${heading} ${snippet}.`;
  if (land.length && low !== high) {
    summary = `${heading} Цены от ${formatCurrency(low)} за участок${unit ? ` и от ${unit} за сотку` : ''}.`;
  } else if (unit) {
    const scope =
      units.length < land.length ? ` (известна для ${units.length} из ${land.length})` : '';
    summary += ` Цена сотки${scope}: ${units.length > 1 ? 'от ' : ''}${unit}.`;
  }
  return {
    total,
    minimum: land.length ? low : undefined,
    snippet,
    summary,
    startingPrice: `${land.length ? '' : 'с домом '}${low === high ? '' : 'от '}${amount}`
  } as const;
};
