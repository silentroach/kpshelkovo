import { detailSchema } from './detail-schema';
import { roundHundredths, roundPoint, roundRings } from './rounding';
import type { BuyRow } from './types';

const outline = ({ code, rings, status }: BuyRow['scheme']['neighbors'][number]) => {
  const contours = roundRings(rings);
  return status ? [code, contours, status] : [code, contours];
};

export const buildDetail = (code: string, scheme: BuyRow['scheme'], offer?: BuyRow['offer']) =>
  detailSchema.parse({
    code,
    labelM: roundPoint(scheme.labelM),
    roads: scheme.roads?.map(({ start, end, asphalt }) => [
      roundPoint(start),
      roundPoint(end),
      asphalt
    ]),
    available: [...scheme.neighbors, ...(scheme.surroundings ?? [])]
      .filter(({ available }) => available)
      .map(({ code }) => code),
    sides: scheme.sides.map(({ start, end, lengthM }) => [
      roundPoint(start),
      roundPoint(end),
      roundHundredths(lengthM)
    ]),
    neighbors: scheme.neighbors.map(outline),
    surroundings: scheme.surroundings?.map(outline),
    history: offer?.source === 'developer' ? offer.history.map(({ on, price }) => [on, price]) : []
  });
