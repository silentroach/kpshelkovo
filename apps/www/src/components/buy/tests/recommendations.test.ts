import { expect, it } from 'vitest';

import type { BuySummary } from '@/components/buy/data/types';
import { recommendations } from '@/components/buy/offer/recommendations';

const land = (code: string, price: number, areaM2 = 1000): BuySummary => ({
  parcel: { code, part: 'shr', areaM2, cadastralNumbers: [], aliases: [], features: [] },
  offer: { source: 'developer', status: 'available', price },
  scheme: { neighborCount: 2, rings: [], soldCount: 0, sharedBoundaryM: 50 },
  checkpoints: {},
  unitPrice: (price * 100) / areaM2
});

const origin = land('SHR-A1', 1_000_000);
const codes = (rows: readonly BuySummary[]) => rows.map((row) => row.parcel.code);

it('falls back to the same property type within an inclusive 15% price range', () => {
  const house = {
    ...origin,
    offer: { ...origin.offer, house: {} },
    parcel: { ...origin.parcel, code: 'SHR-A5' }
  };
  const result = recommendations(origin, [
    origin,
    house,
    land('SHR-A2', 850000),
    land('SHR-A3', 1150000),
    land('SHR-A4', 849999)
  ]);
  expect(codes(result.picks)).toEqual(['SHR-A2', 'SHR-A3']);
});

it('keeps a small sample and counts only strictly higher prices per unit', () => {
  const peers = [land('SHR-A2', 1100000, 1100), land('SHR-A3', 1100000)];
  const result = recommendations({ ...origin, similarCodes: codes(peers) }, [
    ...peers,
    land('SHR-A4', 1000000)
  ]);
  expect(codes(result.picks)).toEqual(['SHR-A3', 'SHR-A2']);
  expect(result.moreExpensive).toBe(1);
});

it('ranks the full group before limiting results and ignores incomplete criteria', () => {
  const peers = [1200, 1160, 1130, 1090, 1010].map((area, index) =>
    land(`SHR-B${index}`, 1000000, area)
  );
  const result = recommendations(
    { ...origin, comparison: { codes: codes(peers), difference: 0, median: 100000, percent: 0 } },
    peers
  );
  expect(codes(result.picks)).toEqual(['SHR-B4', 'SHR-B3', 'SHR-B2']);
  expect(result.total).toBe(5);
});
