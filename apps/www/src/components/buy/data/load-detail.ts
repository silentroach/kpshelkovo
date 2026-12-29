import type { BuyDetail, BuyRow, BuySummary } from './types';

export const loadDetail = async (row: BuySummary): Promise<BuyRow> => {
  const response = await fetch(`/buy/details/${row.parcel.code}.json`, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(String(response.status));
  }
  const detail: BuyDetail = await response.json();
  if (detail.code !== row.parcel.code) {
    throw new Error(detail.code);
  }
  return withDetail(row, detail);
};

export function detailScheme(
  base: Pick<BuySummary['scheme'], 'rings' | 'sharedBoundaryM' | 'soldCount'>,
  detail: BuyDetail
): BuyRow['scheme'] {
  const outline = ([code, rings, status]: BuyDetail['neighbors'][number]) => ({
    code,
    rings,
    status,
    available: detail.available?.includes(code),
    wooded: detail.wooded?.includes(code)
  });
  return {
    ...base,
    labelM: detail.labelM,
    forest: detail.forest && {
      rings: detail.forest.rings,
      contacts: detail.forest.contacts.map(([start, end, lengthM, side]) => ({
        start,
        end,
        lengthM,
        side
      }))
    },
    sides: detail.sides.map(([start, end, lengthM]) => ({ start, end, lengthM })),
    roads: detail.roads?.map(([start, end, asphalt]) => ({ start, end, asphalt })),
    surroundings: detail.surroundings?.map(outline),
    neighbors: detail.neighbors.map(outline)
  };
}

export const withDetail = (row: BuySummary, detail: BuyDetail): BuyRow => ({
  ...row,
  offer:
    row.offer.source === 'private'
      ? row.offer
      : { ...row.offer, history: detail.history.map(([on, price]) => ({ on, price })) },
  scheme: detailScheme(row.scheme, detail)
});
