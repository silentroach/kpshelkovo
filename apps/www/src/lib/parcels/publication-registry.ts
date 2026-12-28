import type { ParcelListing } from './listing-types.ts';
import type { ListingSeries, PublicationRecord } from './publication-types.ts';
import type { Parcel, ParcelsDataset } from './types.ts';
import type { ParcelUpdate } from './update-types.ts';

const numbersOf = (parcel: Parcel) =>
  parcel.cadastralParts.map((part) => part.cadastralNumber).sort();

const updateSeries = (
  row: PublicationRecord,
  listing?: ParcelListing,
  on?: string
): PublicationRecord['series'] => {
  const last = row.series.at(-1);
  const active = last && !last.closed ? last : undefined;
  const same =
    active &&
    listing &&
    active.publishedOn === listing.publishedOn &&
    active.house === !!listing.house;
  if ((!listing && !active) || (same && active.observations.at(-1)!.price === listing.price)) {
    return row.series;
  }
  if (!on) {
    throw new Error(
      `Update private price history for ${row.numbers} with parcels:update listings --on YYYY-MM-DD`
    );
  }
  if (on < (last?.observations.at(-1)?.on ?? '') || (listing && on < listing.publishedOn)) {
    throw new Error(`${row.numbers}: observation ${on} predates publication or previous price`);
  }
  if (same) {
    return [
      ...row.series.slice(0, -1),
      {
        ...active,
        observations: [...active.observations, { on, price: listing.price }]
      }
    ];
  }
  const series = active
    ? [...row.series.slice(0, -1), { ...active, closed: true }]
    : [...row.series];
  if (listing) {
    series.push({
      publishedOn: listing.publishedOn,
      closed: false,
      house: !!listing.house,
      observations: [{ on: listing.publishedOn, price: listing.price }]
    });
  }
  return series;
};

// Импортёр связывает прежний набор номеров с сохранённой редакционной записью.
const reconcileBindings = (
  records: readonly PublicationRecord[],
  parcels: readonly Parcel[],
  changes: Pick<ParcelUpdate, 'bindings'>
): readonly PublicationRecord[] => {
  return records.map((row) => {
    if (row.archived) {
      return row;
    }
    const key = row.numbers.join();
    const binding = changes.bindings.find(
      ({ retained, absorbed }) => retained === key || absorbed.includes(key)
    );
    if (!binding) {
      return row;
    }
    if (binding.absorbed.length && row.series.at(-1)?.closed === false) {
      throw new Error(`Close private listing before merging ${row.numbers}`);
    }
    if (binding.retained === key) {
      const parcel = parcels.find((item) => item.code === binding.code)!;
      return { ...row, numbers: numbersOf(parcel) };
    }
    return { ...row, archived: true };
  });
};

export const reconcilePublications = (
  records: readonly PublicationRecord[],
  dataset: Pick<ParcelsDataset, 'parcels' | 'listings'>,
  options?: { readonly on?: string; readonly changes?: Pick<ParcelUpdate, 'bindings'> }
): {
  readonly records: readonly PublicationRecord[];
  readonly history: ReadonlyMap<string, readonly ListingSeries[]>;
} => {
  const { parcels, listings } = dataset;
  const rows = options?.changes ? reconcileBindings(records, parcels, options.changes) : records;
  const byNumbers = new Map<string, PublicationRecord>();
  const next: PublicationRecord[] = [];
  for (const row of rows) {
    if (row.archived) {
      next.push(row);
      continue;
    }
    const key = row.numbers.join();
    if (byNumbers.has(key)) {
      throw new Error(`Duplicate publication for ${key}`);
    }
    byNumbers.set(key, row);
  }
  const history = new Map<string, readonly ListingSeries[]>();
  for (const parcel of parcels) {
    const numbers = numbersOf(parcel);
    const key = numbers.join();
    const previous = byNumbers.get(key);
    if (previous?.genplan) {
      throw new Error(
        `Restore archived genplan history for ${parcel.code} with parcels:update genplans`
      );
    }
    const listing = listings?.get(parcel.code);
    if (!previous && !listing) {
      continue;
    }
    byNumbers.delete(key);
    const series = updateSeries(previous ?? { numbers, series: [] }, listing, options?.on);
    if (series.length) {
      next.push({ numbers, series });
      history.set(
        parcel.code,
        series.map(({ publishedOn, house, observations }) => ({ publishedOn, house, observations }))
      );
    }
  }
  for (const row of byNumbers.values()) {
    next.push({ ...row, series: updateSeries(row, undefined, options?.on) });
  }
  return { records: next, history };
};
