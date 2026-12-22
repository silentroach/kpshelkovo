import type { PlaceClosure } from './types';

const CLOSURE_WINDOW_MS = 24 * 60 * 60 * 1000;

export const getPlaceClosurePhase = (
  closure: PlaceClosure,
  nowMs: number
): 'upcoming' | 'active' | 'ended' => {
  if (nowMs < closure.start) {
    return 'upcoming';
  }
  if (closure.end !== undefined && nowMs >= closure.end) {
    return 'ended';
  }
  return 'active';
};

export const getPlaceClosureBoundaries = (
  closure: PlaceClosure,
  buildMs: number
): { readonly start?: number; readonly end?: number } => {
  const horizon = buildMs + CLOSURE_WINDOW_MS;
  return {
    start: closure.start > buildMs && closure.start <= horizon ? closure.start : undefined,
    end:
      closure.end !== undefined && closure.end > buildMs && closure.end <= horizon
        ? closure.end
        : undefined
  };
};
