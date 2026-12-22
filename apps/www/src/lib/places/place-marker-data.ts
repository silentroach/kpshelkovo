import { getPlaceClosureBoundaries, getPlaceClosurePhase } from './closures';
import type { PlaceMarkerClosure, PlaceMarkerClosureChange } from './place-marker-types';
import type { Place } from './types';

export const toPlaceMarkerClosure = (place: Place): PlaceMarkerClosure | undefined => {
  const { closures, closureSnapshot, manualClosure } = place;
  if (!closures?.length || !closureSnapshot || manualClosure) {
    return;
  }

  const { buildMs, runtimeOpeningHours } = closureSnapshot;
  const boundaries = new Set<number>();
  for (const closure of closures) {
    const { start, end } = getPlaceClosureBoundaries(closure, buildMs);
    if (start !== undefined) {
      boundaries.add(start);
    }
    if (end !== undefined) {
      boundaries.add(end);
    }
  }

  const initialClosed = place.availability === 'closed';
  let closed = initialClosed;
  const changes: PlaceMarkerClosureChange[] = [];
  for (const at of [...boundaries].sort((a, b) => a - b)) {
    const next = closures.some((closure) => getPlaceClosurePhase(closure, at) === 'active');
    if (next === closed) {
      continue;
    }

    changes.push({ at, closed: next });
    closed = next;
  }
  if (!initialClosed && !changes.length) {
    return;
  }

  return {
    initialClosed,
    changes: changes.length ? changes : undefined,
    openingHours:
      initialClosed && changes.some((change) => !change.closed) ? runtimeOpeningHours : undefined
  };
};
