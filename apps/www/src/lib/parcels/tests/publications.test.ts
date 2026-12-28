import { describe, expect, it } from 'vitest';

import { readPublications, writePublications } from '../publication-mapper';
import { reconcilePublications } from '../publication-registry';
import type { PublicationRecord } from '../publication-types';
import type { Parcel } from '../types';

const a = '50:33:0010101:2998';
const b = '50:33:0010101:2999';
const c = '50:33:0010101:3000';
const code = 'SHR-L43';
const alias = 'SHR-L44';
const parcel: Parcel = {
  code,
  part: 'shr',
  aliases: [alias],
  cadastralParts: [{ cadastralNumber: a, geometry: { type: 'Polygon', coordinates: [] } }],
  features: [],
  priceHistory: [{ on: '2026-01-01', price: 100 }],
  status: 'available',
  body: ''
};
const sold: Parcel = { ...parcel, status: 'sold' };
const listing = { price: 200, publishedOn: '2026-02-01', url: 'https://example.org/ad' };
const data = (price: number, publishedOn = listing.publishedOn) => ({
  parcels: [sold],
  listings: new Map([[code, { ...listing, price, publishedOn }]])
});
const on = '2026-02-05';
const first = reconcilePublications([], data(200), { on }).records;
const closed = reconcilePublications(first, { parcels: [sold] }, { on }).records;

describe('price history identity', () => {
  it('needs no history file entries for developer offers or their aliases', () => {
    expect(reconcilePublications([], { parcels: [parcel] }).records).toEqual([]);
    expect(reconcilePublications([], { parcels: [sold] }, { on }).records).toEqual([]);
  });

  it('keeps prices across disappearance and renaming without storing any designation', () => {
    const absent = reconcilePublications(closed, { parcels: [] });
    const yaml = writePublications(absent.records);
    expect(yaml).not.toMatch(/SHR-|codes|\/buy\//);
    const renamed = { ...parcel, code: alias, aliases: [] };
    const returned = reconcilePublications(readPublications(yaml), { parcels: [renamed] });
    expect([...returned.history.keys()]).toEqual([alias]);
    expect(returned.history.get(alias)).toEqual(
      reconcilePublications(closed, { parcels: [parcel] }).history.get(code)
    );
  });

  it('allows code reuse without transferring prices and rejects duplicate histories', () => {
    const extra = { cadastralNumber: b, geometry: parcel.cadastralParts[0]!.geometry };
    const replacement = { ...sold, cadastralParts: [...sold.cadastralParts, extra] };
    const next = reconcilePublications(closed, { parcels: [replacement] }, { on });
    expect(next.history.size).toBe(0);
    expect(next.records).toEqual(closed);
    expect(() => reconcilePublications([...closed, ...closed], { parcels: [] })).toThrow(
      /Duplicate.*2998/
    );
  });

  it('uses the complete unordered cadastral set for private series', () => {
    const group = {
      ...parcel,
      aliases: [],
      cadastralParts: [a, b].map((cadastralNumber) => ({
        cadastralNumber,
        geometry: parcel.cadastralParts[0]!.geometry
      }))
    };
    const { records } = reconcilePublications([], { ...data(200), parcels: [group] }, { on });
    const reordered = { ...group, cadastralParts: group.cadastralParts.toReversed() };
    expect(
      reconcilePublications(records, { ...data(200), parcels: [reordered] }).history.get(code)
    ).toHaveLength(1);
  });

  it('preserves the chosen record and archives absorbed series on merge', () => {
    const rows: readonly PublicationRecord[] = [closed[0]!, { ...closed[0]!, numbers: [b] }];
    const merged = {
      ...sold,
      cadastralParts: [{ ...sold.cadastralParts[0]!, cadastralNumber: c }]
    };
    const result = reconcilePublications(
      rows,
      { parcels: [merged] },
      {
        changes: { bindings: [{ code, retained: a, absorbed: [b] }] }
      }
    );
    expect(result.history.get(code)).toHaveLength(1);
    expect(result.records.filter((row) => row.archived)).toEqual([{ ...rows[1], archived: true }]);
    expect(() =>
      reconcilePublications(
        first,
        { parcels: [merged] },
        {
          changes: { bindings: [{ code, retained: a, absorbed: [b] }] }
        }
      )
    ).toThrow(/Close private listing before merging/);
  });
});

describe('private publication series', () => {
  it('keeps a listing through unrelated changes to the developer price', () => {
    const changed = { ...parcel, priceHistory: [...parcel.priceHistory, { on, price: 150 }] };
    const result = reconcilePublications(
      first,
      { parcels: [changed], listings: data(200).listings },
      {
        changes: { bindings: [] }
      }
    );
    expect(result.records).toEqual(first);
    expect(reconcilePublications(closed, { parcels: [changed] }).history.get(code)).toEqual(
      result.history.get(code)
    );
  });

  it('records publication, same-day changes, removal and return without touching developer history', () => {
    const changed = reconcilePublications(first, data(250), { on });
    const repeated = reconcilePublications(changed.records, data(250), { on: '2026-02-06' });
    expect(repeated.records).toEqual(changed.records);
    const again = reconcilePublications(changed.records, data(200), { on });
    const removed = reconcilePublications(again.records, { parcels: [sold] }, { on });
    const yaml = writePublications(removed.records);
    expect(yaml).not.toContain(listing.url);
    const returned = reconcilePublications(readPublications(yaml), data(200, '2026-02-10'), {
      on: '2026-02-11'
    });
    expect(returned.history.get(code)).toMatchInlineSnapshot(`
      [
        {
          "house": false,
          "observations": [
            {
              "on": "2026-02-01",
              "price": 200,
            },
            {
              "on": "2026-02-05",
              "price": 250,
            },
            {
              "on": "2026-02-05",
              "price": 200,
            },
          ],
          "publishedOn": "2026-02-01",
        },
        {
          "house": false,
          "observations": [
            {
              "on": "2026-02-10",
              "price": 200,
            },
          ],
          "publishedOn": "2026-02-10",
        },
      ]
    `);
    expect(sold.priceHistory).toEqual([{ on: '2026-01-01', price: 100 }]);
  });

  it('requires explicit observation dates and rejects stale listings during build and import', () => {
    expect(() => reconcilePublications(first, data(300))).toThrow(/history.*2998/);
    expect(() =>
      reconcilePublications(first, { parcels: [sold] }, { changes: { bindings: [] } })
    ).toThrow(/history.*2998/);
    expect(() => reconcilePublications(first, data(300), { on: '2026-01-20' })).toThrow(/predates/);
  });

  it('starts a separate series for a house or a new placement even at an unchanged price', () => {
    const replacement = reconcilePublications(first, data(200, on), { on });
    const house = reconcilePublications(
      replacement.records,
      {
        parcels: [sold],
        listings: new Map([[code, { ...listing, publishedOn: on, house: {} }]])
      },
      { on }
    );
    expect(house.history.get(code)?.map((series) => series.house)).toEqual([false, false, true]);
  });
});
