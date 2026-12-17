import { detailSchema } from './detail-schema';
import type { BuyRow, BuySummary } from './types';

export const loadDetail = async (row: BuySummary): Promise<BuyRow> => {
  const response = await fetch(`/buy/details/${row.parcel.code}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(String(response.status));
  const detail = detailSchema.parse(await response.json());
  if (detail.code !== row.parcel.code) throw new Error(detail.code);
  return {
    ...row,
    offer: row.offer.source === 'private' ? row.offer : { ...row.offer, history: detail.history },
    scheme: {
      ...row.scheme,
      labelM: detail.labelM,
      sides: detail.sides,
      neighbors: detail.neighbors.map((neighbor) => ({ ...neighbor, status: neighbor.status }))
    }
  };
};
