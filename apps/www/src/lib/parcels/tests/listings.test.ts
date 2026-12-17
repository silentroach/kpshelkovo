import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import { resolveParcelListings } from '../listings';
import { buildParcelsDataset } from '../load';
import { RawParcelSchema } from '../raw-schema';

const number = '50:33:0010101:2998';
const other = '50:33:0010101:2999';
const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [37.74, 55.05],
      [37.75, 55.05],
      [37.75, 55.06],
      [37.74, 55.05]
    ]
  ]
};
const entry = {
  id: 'shr/l/l43',
  body: '',
  data: RawParcelSchema.parse({
    code: 'SHR-L43',
    aliases: ['SHR-L44'],
    cadastral_number: number,
    geometry,
    status: 'sold',
    price_history: [{ on: '2025-01-01', price: 2500000 }]
  })
};
const listing = {
  parcel: 'SHR-L44',
  cadastral_numbers: [number],
  price: 3800000,
  url: 'https://example.org/offer',
  published_on: '2024-01-01',
  house: { area_m2: 123.5 }
};

describe('manual parcel listings', () => {
  it('keeps a listing through a rename and sale until manually removed', () => {
    const yaml = stringify([listing]);
    const before = { data: { ...entry.data, code: listing.parcel, aliases: [] } };
    expect(resolveParcelListings(yaml, [before]).has(listing.parcel)).toBe(true);

    const dataset = buildParcelsDataset([entry], yaml);
    expect(Array.from(dataset.listings!)).toMatchInlineSnapshot(`
      [
        [
          "SHR-L43",
          {
            "house": {
              "areaM2": 123.5,
            },
            "price": 3800000,
            "publishedOn": "2024-01-01",
            "url": "https://example.org/offer",
          },
        ],
      ]
    `);
    const removed = buildParcelsDataset([entry], '[]');
    expect(removed.listings?.size).toBe(0);
    expect(removed.parcels).toEqual(dataset.parcels);
  });

  it.each(['SHR-L43', 'SHR-L44'])('identifies both rows for a duplicate via %s', (parcel) => {
    const yaml = stringify([listing, { ...listing, parcel }]);
    expect(() => buildParcelsDataset([entry], yaml)).toThrow(
      `listings.yaml #2 (${parcel}) conflicts with listings.yaml #1 (SHR-L44) for SHR-L43`
    );
  });

  it('rejects a missing or ambiguous link before writing an update', () => {
    const yaml = stringify([listing]);
    expect(() => resolveParcelListings(yaml, [])).toThrow(/SHR-L44.*missing parcel/);
    expect(() => resolveParcelListings(yaml, [entry, entry])).toThrow(/SHR-L44.*ambiguous/);
  });

  it('checks the entire cadastral set regardless of order, even when the code survives', () => {
    const group = {
      id: entry.id,
      body: '',
      data: RawParcelSchema.parse({
        code: entry.data.code,
        aliases: entry.data.aliases,
        cadastral_parts: [number, other].map((cadastral_number) => ({ cadastral_number, geometry }))
      })
    };
    const yaml = stringify([{ ...listing, cadastral_numbers: [other, number], house: {} }]);
    expect(buildParcelsDataset([group], yaml).listings?.get(entry.data.code)?.house).toBeDefined();
    expect(() => buildParcelsDataset([entry], yaml)).toThrow(/SHR-L44.*composition changed/);
    expect(() => resolveParcelListings(stringify([listing]), [group])).toThrow(
      /composition changed/
    );
    const replacement = { data: { ...entry.data, cadastral_number: other } };
    expect(() => resolveParcelListings(stringify([listing]), [replacement])).toThrow(
      /composition changed/
    );
  });

  it.each(['http://example.org', 'javascript:alert(1)', '/offer', 'https://'])(
    'rejects unsafe or incomplete links: %s',
    (url) => {
      expect(() => buildParcelsDataset([entry], stringify([{ ...listing, url }]))).toThrow(
        /listings.yaml:.*"url"/s
      );
    }
  );
});
