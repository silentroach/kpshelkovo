import { getPlaceClosingTime } from './opening-hours';
import type { PlaceMarkerClosure, PlaceMarkerState } from './place-marker-types';
import type { PlaceOpeningHours } from './types';

export const getPlaceMarkerState = (
  openingHours: PlaceOpeningHours | undefined,
  availability: 'closed' | undefined,
  closure: PlaceMarkerClosure | undefined,
  now: Date
): PlaceMarkerState => {
  if (!closure && availability === 'closed') {
    return { closure: 'closed', hasOpeningHours: false };
  }

  const nowMs = now.valueOf();
  const nextChange = closure?.changes?.findIndex(({ at }) => at > nowMs) ?? -1;
  const lastChange = nextChange < 0 ? closure?.changes?.at(-1) : closure?.changes?.[nextChange - 1];
  if (lastChange?.closed ?? closure?.initialClosed) {
    return { closure: 'temporary', hasOpeningHours: false };
  }

  const hours = openingHours ?? closure?.openingHours;
  const nextClosureMs = nextChange >= 0 ? closure?.changes?.[nextChange]?.at : undefined;
  return {
    hasOpeningHours: Boolean(hours),
    closingTime: hours ? getPlaceClosingTime(hours, now, nextClosureMs) : undefined
  };
};
