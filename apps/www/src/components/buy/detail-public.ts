import { detailSchema } from './detail-schema';
import { roundHundredths, roundPoint, roundRings } from './rounding';
import type { BuyRow } from './types';

export const buildDetail = (code: string, scheme: BuyRow['scheme'], offer: BuyRow['offer']) =>
  detailSchema.parse({
    code,
    labelM: roundPoint(scheme.labelM),
    sides: scheme.sides.map(({ start, end, lengthM }) => [
      roundPoint(start),
      roundPoint(end),
      roundHundredths(lengthM)
    ]),
    neighbors: scheme.neighbors.map(({ code, rings, status }) => {
      const contours = roundRings(rings);
      return status ? [code, contours, status] : [code, contours];
    }),
    history: offer.source === 'developer' ? offer.history.map(({ on, price }) => [on, price]) : []
  });
