import { describe, expect, it } from 'vitest';

import { compareParcelOffers, resolveParcelOffer, selectParcelOffers } from '../offers';
import type { Parcel } from '../types';

const plot = (code: string, overrides?: Partial<Parcel>): Parcel => ({
  code,
  aliases: [],
  part: 'shv',
  cadastralParts: [],
  areaM2: 1000,
  features: ['near_forest', 'near_river'],
  status: 'available',
  priceHistory: [{ on: '2026-09-22', price: 4_000_000 }],
  body: '',
  ...overrides
});

const listing = { price: 3_000_000, url: 'https://example.org/ad', publishedOn: '2026-01-01' };

describe('active parcel offers', () => {
  it('uses only the private listing to determine whether the price includes a house', () => {
    const parcel = plot('SHV-A1', { status: 'sold', house: { areaM2: 339 } });
    const positions = [listing, { ...listing, house: {} }].map((ad) => {
      const [position] = selectParcelOffers({
        parcels: [parcel],
        listings: new Map([[parcel.code, ad]])
      });
      return { house: position!.offer.house, unitPrice: position!.unitPrice };
    });
    expect(positions).toStrictEqual([
      { house: undefined, unitPrice: 300_000 },
      { house: {}, unitPrice: undefined }
    ]);
  });

  it('uses the listing alone during reservation and after sale; removal follows current status', () => {
    const reserved = plot('SHV-A1', {
      status: 'reserved',
      secondarySale: true
    });
    const sold = plot(reserved.code, { status: 'sold' });
    for (const parcel of [reserved, sold]) {
      expect(resolveParcelOffer(parcel, listing)).toStrictEqual({
        source: 'private',
        ...listing,
        house: undefined
      });
    }
    expect(resolveParcelOffer(reserved)).toMatchObject({ status: 'reserved', price: 4_000_000 });
    expect(resolveParcelOffer(sold)).toBeUndefined();
  });

  it('rejects an unpriced reservation after the private listing is removed', () => {
    const parcel = plot('SHV-A1', { status: 'reserved', priceHistory: [] });
    expect(resolveParcelOffer(parcel, listing)?.price).toBe(listing.price);
    expect(() => resolveParcelOffer(parcel)).toThrow(/price.*SHV-A1/);
  });

  it('compares the last two observations even on the same day', () => {
    const parcel = plot('SHV-A1', {
      priceHistory: [
        { on: '2026-09-22', price: 6_000_000 },
        { on: '2026-12-01', price: 4_000_000 },
        { on: '2026-12-01', price: 4_400_000 }
      ]
    });
    expect(resolveParcelOffer(parcel)).toMatchObject({
      price: 4_400_000,
      lastChange: { previousOn: '2026-12-01', amount: 400_000, percent: 10 }
    });
    expect(resolveParcelOffer(plot('SHV-A2'))).toMatchObject({ lastChange: undefined });
  });

  it('never prices a house as vacant land, including a listing without known house area', () => {
    const positions = selectParcelOffers({
      parcels: [
        plot('SHV-A1', { house: { areaM2: 225 } }),
        plot('SHV-A2', { status: 'sold' }),
        plot('SHV-A3', { areaM2: undefined })
      ],
      listings: new Map([['SHV-A2', { ...listing, house: {} }]])
    });
    expect(positions.map(({ unitPrice }) => unitPrice)).toEqual([undefined, undefined, undefined]);
  });
});

describe('land price peers', () => {
  const target = plot('SHV-A1', { aliases: ['SHV-B1'] });
  const parcels = [
    target,
    plot('SHV-A2', { areaM2: 800, status: 'reserved' }),
    plot('SHV-A3', { areaM2: 1200 }),
    plot('SHV-A4', { features: ['near_river', 'near_forest'], aliases: ['SHV-B4'] }),
    plot('SHV-A5', { areaM2: 1100 }),
    plot('SHV-A6', { areaM2: 799 }),
    plot('SHV-A7', { areaM2: 1201 }),
    plot('SHV-A8', { house: {} }),
    plot('SHV-A9', { features: ['near_river'] }),
    plot('SHF-A1', { part: 'shf' }),
    plot('SHV-A11', { areaM2: undefined })
  ];

  it('requires five other positions, including both boundaries and the replacement price once', () => {
    const rows = [...parcels, plot('SHV-A12', { status: 'reserved' })];
    expect(compareParcelOffers(selectParcelOffers({ parcels })).has(target.code)).toBe(false);
    const positions = selectParcelOffers({
      parcels: rows,
      listings: new Map([['SHV-A12', listing]])
    });
    const comparison = compareParcelOffers(positions).get(target.code);
    expect(comparison?.codes).toEqual(['SHV-A12', 'SHV-A3', 'SHV-A5', 'SHV-A4', 'SHV-A2']);
    expect(comparison?.median).toBe(400_000_000 / 1100);
    expect(comparison?.percent).toBeCloseTo(10);
  });

  it('averages the middle two exact prices before rounding', () => {
    const rows = [...parcels, plot('SHV-A12'), plot('SHV-A13', { areaM2: 1150 })];
    const comparison = compareParcelOffers(selectParcelOffers({ parcels: rows })).get(target.code);
    expect(comparison?.median).toBe((400_000_000 / 1100 + 400_000) / 2);
  });
});
