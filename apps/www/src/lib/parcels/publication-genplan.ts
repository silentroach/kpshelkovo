import type { PublicationRecord } from './publication-types.ts';
import { RawParcelSchema } from './raw-schema.ts';
import { cadastralKey, legacyPriceHouse, nextPriceObservation } from './reconcile.ts';
import type { ParcelUpdate, SavedParcel } from './update-types.ts';

/** Переносим только историю: контур, статус и условия всегда берём из нового импорта. */
export const transferGenplanHistory = (
  publications: readonly PublicationRecord[],
  previous: readonly SavedParcel[],
  update: Pick<ParcelUpdate, 'records' | 'bindings'>
) => {
  const current = new Map(update.records.map((record) => [cadastralKey(record), record.data.code]));
  const rebound = new Set(update.bindings.map(({ code }) => code));
  const excluded = new Set(
    update.bindings.flatMap(({ retained, absorbed }) => [retained, ...absorbed])
  );
  const returning = new Map<string, NonNullable<PublicationRecord['genplan']>>();
  const removed = new Map<string, PublicationRecord>();
  for (const record of previous) {
    const key = cadastralKey(record);
    const { data } = record;
    if (!data.price_history.length || current.has(key) || excluded.has(key)) {
      continue;
    }
    removed.set(key, {
      numbers: key.split(','),
      series: [],
      genplan: {
        history: data.price_history,
        house: data.price_history.at(-1)?.house ?? data.last_price_house ?? !!data.house
      }
    });
  }
  const rows: PublicationRecord[] = [];
  for (const row of publications) {
    const key = row.numbers.join();
    if (row.archived || excluded.has(key)) {
      rows.push(row);
      continue;
    }
    const missing = removed.get(key);
    if (missing) {
      if (row.genplan) {
        throw new Error(`Duplicate genplan history for ${key}`);
      }
      rows.push({ ...missing, series: row.series });
      removed.delete(key);
      continue;
    }
    const code = current.get(key);
    if (code) {
      if (rebound.has(code) && (row.genplan || row.series.length)) {
        throw new Error(`${code}: cannot transfer prices over saved history for ${key}`);
      }
      if (row.genplan) {
        if (returning.has(key)) {
          throw new Error(`Duplicate genplan history for ${key}`);
        }
        returning.set(key, row.genplan);
      }
      if (row.series.length) {
        rows.push({ numbers: row.numbers, series: row.series });
      }
    } else {
      rows.push(row);
    }
  }
  rows.push(...removed.values());
  const records = update.records.map((record) => {
    const archived = returning.get(cadastralKey(record));
    if (!archived) {
      return record;
    }
    const [first, ...rest] = record.data.price_history;
    const history = [...archived.history];
    if (first) {
      const observation = nextPriceObservation(history.at(-1), archived.house, {
        on: first.on,
        price: first.price,
        house: first.house ?? !!record.data.house
      });
      if (observation) {
        history.push(observation);
      }
    }
    history.push(...rest);
    const data = RawParcelSchema.parse({
      ...record.data,
      last_price_house: legacyPriceHouse(history.at(-1), archived.house, !!record.data.house),
      price_history: history
    });
    return { ...record, data };
  });
  return { publications: rows, records };
};
