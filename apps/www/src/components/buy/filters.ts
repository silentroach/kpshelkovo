import { createNumberFormatterRu } from '@shelkovo/format';
import * as z from 'zod/mini';

import { parseNumberField } from '@/components/number-field';
import {
  PARCEL_CODE,
  PARCEL_FEATURES,
  PARCEL_PARTS,
  type ParcelFeature
} from '@/lib/parcels/schema';

import type { Bound, Filters, Selection, Sort } from './filters.types';
import { featureName, numberLabel } from './format';
import type { BuySummary } from './types';

export const sortGroups = [
  {
    label: 'Цена',
    options: [
      ['price', 'Цена участка'],
      ['unit', 'Цена сотки']
    ]
  },
  {
    label: 'Сравнение цен',
    options: [
      ['median', 'К медиане, %'],
      ['change', 'Сначала снижение цены', 'Сначала рост цены']
    ]
  },
  {
    label: 'Участок',
    options: [
      ['area', 'Площадь'],
      ['code', 'Номер'],
      ['feature', 'Особенности']
    ]
  },
  {
    label: 'Открытый КПП и соседи',
    options: [
      ['checkpoint', 'До открытого КПП'],
      ['neighbors', 'Число соседей']
    ]
  }
] as const;

const sorts = sortGroups.flatMap(({ options }) =>
  options.flatMap(([id]) => [id, `-${id}`] as const)
);

export const offerTypes = [
  ['', 'С домом и без'],
  ['house', 'С домом'],
  ['plot', 'Только земля']
] as const;

const bounds = ['priceFrom', 'priceTo', 'areaFrom', 'areaTo', 'unitTo'] as const;
export const isPrice = (key: Bound) => key === 'priceFrom' || key === 'priceTo';
export const formatRubles = createNumberFormatterRu({ useGrouping: 'always' });

const price = z.optional(z.number('Укажите цену участка в целых рублях, не меньше нуля.'));
const area = z.optional(z.number('Укажите площадь участка числом в сотках.'));
const ordered = (from?: number, to?: number) =>
  from === undefined || to === undefined || from <= to;
const boundsSchema = z
  .strictObject({
    priceFrom: price,
    priceTo: price,
    areaFrom: area,
    areaTo: area,
    unitTo: z.optional(z.number('Проверьте цену сотки. Введите число не меньше нуля.'))
  })
  .check(
    z.refine(
      ({ priceFrom, priceTo }) => ordered(priceFrom, priceTo),
      'Минимальная цена не может быть выше максимальной.'
    ),
    z.refine(
      ({ areaFrom, areaTo }) => ordered(areaFrom, areaTo),
      'Минимальная площадь не может быть больше максимальной.'
    )
  );

const parseBounds = (filters: Filters) => {
  const values: Partial<Record<Bound, number | string>> = {};
  for (const key of bounds) {
    const field = parseNumberField(filters[key], isPrice(key));
    if (field.kind !== 'empty') {
      values[key] = field.kind === 'value' ? field.value : filters[key];
    }
  }
  const result = boundsSchema.safeParse(values);
  return result.success ? result.data : result.error.issues[0]!.message;
};

export const availableFeatures = (rows: readonly BuySummary[]) =>
  PARCEL_FEATURES.filter((feature) => rows.some(({ parcel }) => parcel.features.includes(feature)));

export const readFilters = (
  params: URLSearchParams,
  features: readonly ParcelFeature[] = PARCEL_FEATURES
): Filters => {
  const list = <T extends string>(key: string, values: readonly T[]) => {
    const selected = params.get(key)?.split(',');
    return values.filter((value) => selected?.includes(value));
  };
  const bound = (key: Bound) => {
    const text = params.get(key) ?? '';
    const field = parseNumberField(text, isPrice(key));
    if (field.kind !== 'value') {
      return '';
    }
    return isPrice(key) ? formatRubles(field.value) : text;
  };
  const code = params.get('p')?.toUpperCase() ?? '';
  return {
    p: PARCEL_CODE.test(code) ? code : '',
    q: params.get('q') ?? '',
    parts: list('parts', PARCEL_PARTS),
    features: list('features', features),
    priceFrom: bound('priceFrom'),
    priceTo: bound('priceTo'),
    areaFrom: bound('areaFrom'),
    areaTo: bound('areaTo'),
    unitTo: bound('unitTo'),
    type: offerTypes.find(([id]) => id === params.get('type'))?.[0] ?? '',
    deal: params.get('deal') === '1',
    resale: params.get('resale') === '1',
    sort: sorts.find((id) => id === params.get('sort')) ?? 'price'
  };
};

export const defaultFilters = (): Filters => readFilters(new URLSearchParams());

export const hasConditions = (filters: Filters) =>
  Boolean(
    filters.p ||
    filters.q ||
    filters.parts.length ||
    filters.features.length ||
    bounds.some((key) => filters[key]) ||
    filters.type ||
    filters.deal ||
    filters.resale
  );

export const writeFilters = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  for (const key of ['p', 'q', 'type'] as const) {
    if (filters[key]) {
      params.set(key, filters[key]);
    }
  }
  for (const key of ['parts', 'features'] as const) {
    if (filters[key].length) {
      params.set(key, filters[key].join(','));
    }
  }
  for (const key of bounds) {
    const field = parseNumberField(filters[key], isPrice(key));
    if (field.kind === 'value') {
      params.set(key, isPrice(key) ? String(field.value) : filters[key]);
    }
  }
  if (filters.deal) {
    params.set('deal', '1');
  }
  if (filters.resale) {
    params.set('resale', '1');
  }
  if (filters.sort !== 'price') {
    params.set('sort', filters.sort);
  }
  return params;
};

export const sortMetric = (sort: Sort) =>
  (['change', 'median', 'checkpoint', 'neighbors'] as const).find(
    (metric) => sort === metric || sort === `-${metric}`
  );

const normalize = (text: string) =>
  text
    .trim()
    .toUpperCase()
    .replace(/[АВЕКМНРСТХУ]/gu, (letter) => 'ABEKMHPCTXY'['АВЕКМНРСТХУ'.indexOf(letter)]!);

const matchNumber = ({ parcel }: BuySummary, query: string) => {
  if (!query) {
    return 1;
  }
  const codes = [parcel.code, ...parcel.aliases];
  if (
    codes.some((code) => code === query || code.slice(4) === query) ||
    parcel.cadastralNumbers.includes(query)
  ) {
    return 2;
  }
  return codes.some((code) => code.includes(query)) ||
    parcel.cadastralNumbers.some((number) => number.includes(query))
    ? 1
    : 0;
};

function* candidates(
  rows: readonly BuySummary[],
  filters: Filters,
  limits: Readonly<Partial<Record<Bound, number>>>
) {
  const query = normalize(filters.q);
  const { priceFrom, priceTo, areaFrom, areaTo, unitTo } = limits;
  for (const row of rows) {
    const { parcel, offer, comparison, unitPrice } = row;
    if (filters.p && parcel.code !== filters.p) {
      continue;
    }
    if (filters.features.length && !parcel.features.some((f) => filters.features.includes(f))) {
      continue;
    }
    if (filters.type && Boolean(offer.house) !== (filters.type === 'house')) {
      continue;
    }
    if (filters.resale && (offer.source !== 'developer' || !offer.secondarySale)) {
      continue;
    }
    if (filters.deal && (!comparison || comparison.difference >= 0)) {
      continue;
    }
    if (areaFrom !== undefined && (parcel.areaM2 === undefined || parcel.areaM2 / 100 < areaFrom)) {
      continue;
    }
    if (areaTo !== undefined && (parcel.areaM2 === undefined || parcel.areaM2 / 100 > areaTo)) {
      continue;
    }
    if (unitTo !== undefined && (unitPrice === undefined || unitPrice / 1000 > unitTo)) {
      continue;
    }
    if (priceFrom !== undefined && (offer.price === undefined || offer.price < priceFrom)) {
      continue;
    }
    const rank = matchNumber(row, query);
    if (!rank) {
      continue;
    }
    let over = 0;
    if (priceTo !== undefined) {
      if (offer.price === undefined) {
        continue;
      }
      over = Math.max(0, offer.price - priceTo);
    }
    yield { row, rank, over };
  }
}

export const partCounts = (rows: readonly BuySummary[], filters: Filters) => {
  const counts = { shr: 0, shf: 0, shp: 0, shv: 0, all: 0 };
  const limits = parseBounds(filters);
  if (typeof limits === 'string') {
    return counts;
  }
  for (const { row, over } of candidates(rows, filters, limits)) {
    if (over) {
      continue;
    }
    counts[row.parcel.part]++;
    counts.all++;
  }
  return counts;
};

const collator = new Intl.Collator('ru', { numeric: true });

const sortValue = (row: BuySummary, sort: Sort) => {
  switch (sort) {
    case 'price':
    case '-price':
      return row.offer.price;
    case 'unit':
    case '-unit':
      return row.unitPrice;
    case 'area':
    case '-area':
      return row.parcel.areaM2;
    case 'feature':
    case '-feature':
      return row.parcel.features.map(featureName).join(', ') || undefined;
    case 'code':
    case '-code':
      return numberLabel(row);
    case 'change':
    case '-change':
      return row.offer.source === 'developer' ? row.offer.lastChange?.amount : undefined;
    case 'median':
    case '-median':
      return row.comparison?.percent;
    case 'checkpoint':
    case '-checkpoint':
      return row.checkpoints.open?.meters;
    case 'neighbors':
    case '-neighbors':
      return row.scheme.neighborCount;
  }
};

export const selectRows = (rows: readonly BuySummary[], filters: Filters): Selection => {
  const limits = parseBounds(filters);
  if (typeof limits === 'string') {
    return { rows: [], error: limits };
  }
  let nearest: BuySummary | undefined;
  let excess: number | undefined;
  const selected = [];
  for (const { row, rank, over } of candidates(rows, filters, limits)) {
    if (filters.parts.length && !filters.parts.includes(row.parcel.part)) {
      continue;
    }
    if (over) {
      if (excess === undefined || over < excess) {
        nearest = row;
        excess = over;
      }
      continue;
    }
    selected.push({ row, rank, value: sortValue(row, filters.sort) });
  }
  if (!selected.length && nearest) {
    return { rows: [], nearest, excess };
  }
  const direction = filters.sort.startsWith('-') ? -1 : 1;
  const neighbors = sortMetric(filters.sort) === 'neighbors';
  selected.sort((a, b) => {
    if (a.rank !== b.rank) {
      return b.rank - a.rank;
    }
    const x = a.value;
    const y = b.value;
    if (x !== y) {
      if (x === undefined) {
        return 1;
      }
      if (y === undefined) {
        return -1;
      }
      return (
        direction *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : collator.compare(String(x), String(y)))
      );
    }
    if (neighbors) {
      const diff = a.row.scheme.sharedBoundaryM - b.row.scheme.sharedBoundaryM;
      if (diff) {
        return direction * diff;
      }
    }
    return collator.compare(a.row.parcel.code, b.row.parcel.code);
  });
  return { rows: selected.map(({ row }) => row) };
};
