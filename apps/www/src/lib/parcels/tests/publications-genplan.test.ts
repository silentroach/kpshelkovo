import { describe, expect, it } from 'vitest';

import { mapRawParcel } from '../mapper';
import { resolveParcelOffer } from '../offers';
import { transferGenplanHistory } from '../publication-genplan';
import { readPublications, writePublications } from '../publication-mapper';
import { reconcilePublications } from '../publication-registry';
import { RawParcelSchema } from '../raw-schema';
import type { SavedParcel } from '../update-types';

const a = '50:33:0010101:2998';
const b = '50:33:0010101:2999';
const code = 'SHR-L43';
const previous = [
  { on: '2026-01-01', price: 100 },
  { on: '2026-01-02', price: 200 }
];
const fresh = { on: '2026-02-01', price: 200, house: false };
const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [37, 55],
      [38, 55],
      [38, 56],
      [37, 55]
    ]
  ]
};
const record = (
  numbers: readonly string[],
  price_history: SavedParcel['data']['price_history'],
  house = false
): SavedParcel => ({
  path: 'shr/l/l43.md',
  body: '',
  data: RawParcelSchema.parse({
    code,
    price_history,
    house: house ? {} : undefined,
    ...(numbers.length === 1
      ? { cadastral_number: numbers[0], geometry }
      : {
          cadastral_parts: numbers.map((cadastral_number) => ({ cadastral_number, geometry }))
        })
  })
});
const changes = { bindings: [], records: [] };
const disappear = (numbers: readonly string[], house = false) => {
  const removed = transferGenplanHistory([], [record(numbers, previous, house)], changes);
  const archive = reconcilePublications(removed.publications, { parcels: [] }, { changes });
  expect(archive.history.size).toBe(0);
  return readPublications(writePublications(archive.records));
};

describe('genplan history while a parcel has no Markdown record', () => {
  it('restores developer prices under a new code without replacing the private series', () => {
    const series = [
      {
        publishedOn: fresh.on,
        closed: true,
        house: false,
        observations: [{ on: fresh.on, price: 500 }]
      }
    ];
    const removed = transferGenplanHistory(
      [{ numbers: [a], series }],
      [record([a], previous)],
      changes
    );
    const renamed = record([a], [fresh]);
    const restored = transferGenplanHistory(
      readPublications(writePublications(removed.publications)),
      [],
      {
        ...changes,
        records: [{ ...renamed, path: 'shr/l/l44.md', data: { ...renamed.data, code: 'SHR-L44' } }]
      }
    );
    expect(restored.records[0]?.data.price_history).toEqual(previous);
    expect(restored.publications).toEqual([{ numbers: [a], series }]);
  });

  it.each([false, true])(
    'preserves the priced composition through repeated removal and an unpriced return (house=%s)',
    (house) => {
      for (const history of [previous, previous.map((point) => ({ ...point, house }))]) {
        const removed = transferGenplanHistory([], [record([a], history, house)], changes);
        const restored = transferGenplanHistory(
          readPublications(writePublications(removed.publications)),
          [],
          {
            ...changes,
            records: [record([a], [], !house)]
          }
        );
        const unpriced = restored.records[0]!;
        const parcel = mapRawParcel({
          ...unpriced,
          id: 'shr/l/l43',
          data: { ...unpriced.data, status: 'reserved' }
        });
        expect(() => resolveParcelOffer(parcel)).toThrow(/Missing full price for SHR-L43/);
        const absent = transferGenplanHistory(restored.publications, restored.records, changes);
        const archived = readPublications(writePublications(absent.publications));
        expect(archived[0]?.genplan?.house).toBe(house);
        const offer = { ...fresh, price: 300, house: !house };
        const returned = transferGenplanHistory(archived, [], {
          ...changes,
          records: [record([a], [offer], !house)]
        });
        expect(returned.records[0]?.data.price_history).toStrictEqual([...history, offer]);
      }
    }
  );

  it('restores an unordered group after repeated absence and skips the same last price', () => {
    const absent = transferGenplanHistory(disappear([a, b]), [], changes);
    const returned = transferGenplanHistory(absent.publications, [], {
      ...changes,
      records: [record([b, a], [fresh])]
    });
    expect(returned.records[0]?.data.price_history).toEqual(previous);
    expect(returned.publications).toEqual([]);
  });

  it.each([
    { house: true, price: 200, added: [] },
    { house: true, price: 300, added: [{ on: fresh.on, price: 300 }] },
    { house: false, price: 200, added: [fresh] }
  ])(
    'uses the house recorded at removal when returning with house=$house and price=$price',
    ({ house, price, added }) => {
      const archived = disappear([a], true);
      expect(archived[0]?.genplan?.house).toBe(true);
      const returned = transferGenplanHistory(archived, [], {
        ...changes,
        records: [record([a], [{ on: fresh.on, price, house }], house)]
      });
      expect(returned.records[0]?.data.price_history).toStrictEqual([...previous, ...added]);
    }
  );

  it('requires the complete cadastral set to restore history after absence', () => {
    const records = [record([a], [fresh])];
    const subset = transferGenplanHistory(disappear([a, b]), [], { ...changes, records });
    expect(subset.records).toEqual(records);
  });
});
