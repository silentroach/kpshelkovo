import { detailSchema } from './detail-schema';
import { roundHundredths, roundPoint, roundRings } from './rounding';
import type { BuyRow } from './types';

const outline = ({ code, rings, status }: BuyRow['scheme']['neighbors'][number]) => {
  const contours = roundRings(rings);
  return status ? [code, contours, status] : [code, contours];
};

export const buildDetail = (code: string, scheme: BuyRow['scheme'], offer?: BuyRow['offer']) => {
  const plots = [...scheme.neighbors, ...(scheme.surroundings ?? [])];
  const wooded = plots.filter((plot) => plot.wooded).map((plot) => plot.code);
  return detailSchema.parse({
    code,
    labelM: roundPoint(scheme.labelM),
    roads: scheme.roads?.map(({ start, end, asphalt }) => [
      roundPoint(start),
      roundPoint(end),
      asphalt
    ]),
    available: plots.filter((plot) => plot.available).map((plot) => plot.code),
    wooded: wooded.length ? wooded : undefined,
    forest: scheme.forest && {
      rings: roundRings(scheme.forest.rings),
      contacts: scheme.forest.contacts.map(({ start, end, lengthM, side }) => [
        roundPoint(start),
        roundPoint(end),
        roundHundredths(lengthM),
        side
      ])
    },
    sides: scheme.sides.map(({ start, end, lengthM }) => [
      roundPoint(start),
      roundPoint(end),
      roundHundredths(lengthM)
    ]),
    neighbors: scheme.neighbors.map(outline),
    surroundings: scheme.surroundings?.map(outline),
    history: offer?.source === 'developer' ? offer.history.map(({ on, price }) => [on, price]) : []
  });
};
