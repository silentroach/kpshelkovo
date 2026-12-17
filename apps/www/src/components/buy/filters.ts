import { parseNumberField } from '@/components/number-field';
import { PARCEL_FEATURES, PARCEL_PARTS } from '@/lib/parcels/schema';

import type { Filters, Selection, Sort } from './filters.types';
import { featureName, numberLabel } from './format';
import type { BuySummary } from './types';

export const sorts = [
  ['price', 'Сначала дешевле'],
  ['-price', 'Сначала дороже'],
  ['unit', 'Дешевле сотка'],
  ['-unit', 'Дороже сотка'],
  ['-area', 'Больше площадь'],
  ['area', 'Меньше площадь'],
  ['median', 'Сначала дешевле медианы'],
  ['-median', 'Сначала дороже медианы'],
  ['change', 'Сначала снижение цены'],
  ['-change', 'Сначала рост цены'],
  ['code', 'По номеру ↑'],
  ['-code', 'По номеру ↓'],
  ['feature', 'По особенности ↑'],
  ['-feature', 'По особенности ↓'],
  ['checkpoint', 'Ближе к открытому КПП'],
  ['-checkpoint', 'Дальше от открытого КПП'],
  ['neighbors', 'Меньше соседей'],
  ['-neighbors', 'Больше соседей']
] as const;

export const choices = {
  movement: [
    ['', 'Изменение цены'],
    ['down', 'Подешевели'],
    ['up', 'Подорожали'],
    ['single', 'Известна одна цена']
  ],
  type: [
    ['', 'С домом и без'],
    ['house', 'С домом'],
    ['plot', 'Только земля']
  ],
  status: [
    ['', 'Любой статус'],
    ['available', 'Свободные'],
    ['reserved', 'Забронированные']
  ],
  source: [
    ['', 'Все источники'],
    ['developer', 'Застройщик'],
    ['private', 'Частные объявления']
  ]
} as const;

const bounds = ['priceFrom', 'priceTo', 'areaFrom', 'areaTo', 'unitTo'] as const;

const numeric = (text: string) => {
  const field = parseNumberField(text);
  if (field.kind !== 'value' || !Number.isFinite(field.value)) return;
  return field.value;
};

export const readFilters = (params: URLSearchParams): Filters => {
  const list = <T extends string>(key: string, values: readonly T[]) => {
    const selected = params.get(key)?.split(',');
    return values.filter((value) => selected?.includes(value));
  };
  const bound = (key: string) => {
    const text = params.get(key) ?? '';
    return numeric(text) === undefined ? '' : text;
  };
  return {
    q: params.get('q') ?? '',
    parts: list('parts', PARCEL_PARTS),
    features: list('features', PARCEL_FEATURES),
    priceFrom: bound('priceFrom'),
    priceTo: bound('priceTo'),
    areaFrom: bound('areaFrom'),
    areaTo: bound('areaTo'),
    unitTo: bound('unitTo'),
    movement: choices.movement.find(([id]) => id === params.get('movement'))?.[0] ?? '',
    type: choices.type.find(([id]) => id === params.get('type'))?.[0] ?? '',
    status: choices.status.find(([id]) => id === params.get('status'))?.[0] ?? '',
    source: choices.source.find(([id]) => id === params.get('source'))?.[0] ?? '',
    deal: params.get('deal') === '1',
    resale: params.get('resale') === '1',
    sort: sorts.find(([id]) => id === params.get('sort'))?.[0] ?? 'price'
  };
};

export const defaultFilters = (): Filters => readFilters(new URLSearchParams());

export const writeFilters = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  for (const key of ['q', 'movement', 'type', 'status', 'source'] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  for (const key of ['parts', 'features'] as const) {
    if (filters[key].length) params.set(key, filters[key].join(','));
  }
  for (const key of bounds) {
    if (numeric(filters[key]) !== undefined) params.set(key, filters[key]);
  }
  if (filters.deal) params.set('deal', '1');
  if (filters.resale) params.set('resale', '1');
  if (filters.sort !== 'price') params.set('sort', filters.sort);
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
  if (!query) return 1;
  const codes = [parcel.code, ...parcel.aliases];
  if (
    codes.some((code) => code === query || code.slice(4) === query) ||
    parcel.cadastralNumbers.includes(query)
  )
    return 2;
  return codes.some((code) => code.includes(query)) ||
    parcel.cadastralNumbers.some((number) => number.includes(query))
    ? 1
    : 0;
};

const movement = ({ offer }: BuySummary) => {
  if (offer.source !== 'developer') return;
  if (offer.price !== undefined && !offer.lastChange) return 'single';
  const amount = offer.lastChange?.amount;
  if (!amount) return;
  return amount < 0 ? 'down' : 'up';
};

function* candidates(rows: readonly BuySummary[], filters: Filters) {
  const query = normalize(filters.q);
  const priceFrom = numeric(filters.priceFrom);
  const priceTo = numeric(filters.priceTo);
  const areaFrom = numeric(filters.areaFrom);
  const areaTo = numeric(filters.areaTo);
  const unitTo = numeric(filters.unitTo);
  for (const row of rows) {
    const { parcel, offer, comparison, unitPrice } = row;
    if (filters.features.length && !parcel.features.some((f) => filters.features.includes(f)))
      continue;
    if (filters.status && (offer.source !== 'developer' || offer.status !== filters.status))
      continue;
    if (filters.source && offer.source !== filters.source) continue;
    if (filters.type && Boolean(offer.house) !== (filters.type === 'house')) continue;
    if (filters.resale && (offer.source !== 'developer' || !offer.secondarySale)) continue;
    if (filters.deal && (!comparison || comparison.difference >= 0)) continue;
    if (filters.movement && movement(row) !== filters.movement) continue;
    if (areaFrom !== undefined && (parcel.areaM2 === undefined || parcel.areaM2 / 100 < areaFrom))
      continue;
    if (areaTo !== undefined && (parcel.areaM2 === undefined || parcel.areaM2 / 100 > areaTo))
      continue;
    if (unitTo !== undefined && (unitPrice === undefined || unitPrice / 1000 > unitTo)) continue;
    if (priceFrom !== undefined && (offer.price === undefined || offer.price / 1e6 < priceFrom))
      continue;
    const rank = matchNumber(row, query);
    if (!rank) continue;
    let over = 0;
    if (priceTo !== undefined) {
      if (offer.price === undefined) continue;
      over = Math.max(0, offer.price - Math.round(priceTo * 1e6));
    }
    yield { row, rank, over };
  }
}

export const partCounts = (rows: readonly BuySummary[], filters: Filters) => {
  const counts = { shr: 0, shf: 0, shp: 0, shv: 0, all: 0 };
  for (const { row, over } of candidates(rows, filters)) {
    if (over) continue;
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
  let nearest: BuySummary | undefined;
  let excess: number | undefined;
  const selected = [];
  for (const { row, rank, over } of candidates(rows, filters)) {
    if (filters.parts.length && !filters.parts.includes(row.parcel.part)) continue;
    if (over) {
      if (excess === undefined || over < excess) {
        nearest = row;
        excess = over;
      }
      continue;
    }
    selected.push({ row, rank, value: sortValue(row, filters.sort) });
  }
  if (!selected.length && nearest) return { rows: [], nearest, excess };
  const direction = filters.sort.startsWith('-') ? -1 : 1;
  const neighbors = sortMetric(filters.sort) === 'neighbors';
  selected.sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    const x = a.value;
    const y = b.value;
    if (x !== y) {
      if (x === undefined) return 1;
      if (y === undefined) return -1;
      return (
        direction *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : collator.compare(String(x), String(y)))
      );
    }
    if (neighbors) {
      const diff = a.row.scheme.sharedBoundaryM - b.row.scheme.sharedBoundaryM;
      if (diff) return direction * diff;
    }
    return collator.compare(a.row.parcel.code, b.row.parcel.code);
  });
  return { rows: selected.map(({ row }) => row) };
};
