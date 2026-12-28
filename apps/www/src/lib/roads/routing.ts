import { calculateDistance } from '@shelkovo/geo';

import type { EditorialPosition } from '@/lib/geometry/editorial-types';

import type { Location, Route, Segment, Step } from './routing-types';

const length = ({ start, end }: Segment) =>
  calculateDistance(start.point[1], start.point[0], end.point[1], end.point[0]) * 1000;

// Inputs are already on the axis. Allow only the error of rounding coordinates.
export const axisFraction = (
  start: EditorialPosition,
  end: EditorialPosition,
  [x, y]: EditorialPosition
): number | undefined => {
  const scale = Math.cos((y * Math.PI) / 180);
  const dx = (end[0] - start[0]) * scale;
  const dy = end[1] - start[1];
  const px = (x - start[0]) * scale;
  const py = y - start[1];
  const size = dx * dx + dy * dy;
  if (!size) {
    return;
  }
  const t = Math.min(1, Math.max(0, (px * dx + py * dy) / size));
  if (Math.hypot(px - t * dx, py - t * dy) > 1e-8) {
    return;
  }
  return t * Math.sqrt(size) < 1e-8 ? 0 : (1 - t) * Math.sqrt(size) < 1e-8 ? 1 : t;
};

export const locate = (
  segments: readonly Segment[],
  point: EditorialPosition
): Location | undefined => {
  let result: Location | undefined;
  let node: string | undefined;
  for (const segment of segments) {
    const { start, end } = segment;
    const fraction = axisFraction(start.point, end.point, point);
    if (fraction === undefined) {
      continue;
    }
    const id = fraction === 0 ? start.id : fraction === 1 ? end.id : undefined;
    if (result && (!id || id !== node)) {
      return;
    }
    node = id;
    result = { segment, fraction };
  }
  return result;
};

/** Reverse search: one target, all parcel exits. Partial edges keep their own direction and surface. */
export const routesTo = (
  segments: readonly Segment[],
  target: Location,
  mode: 'drive' | 'walk' | 'paved'
) => {
  const permits = (segment: Segment, forward: boolean) => {
    if (mode === 'paved' && !segment.asphalt) {
      return false;
    }
    const direction = mode === 'walk' ? segment.walk : segment.drive;
    return direction === 'both' || direction === (forward ? 'forward' : 'reverse');
  };
  const incoming = new Map<string, Step[]>();
  for (const segment of segments) {
    const meters = length(segment);
    for (const forward of [true, false]) {
      if (!permits(segment, forward)) {
        continue;
      }
      const from = forward ? segment.start : segment.end;
      const to = forward ? segment.end : segment.start;
      const steps = incoming.get(to.id) ?? [];
      steps.push({ id: from.id, meters, asphaltM: segment.asphalt ? meters : 0 });
      incoming.set(to.id, steps);
    }
  }

  const best = new Map<string, Step>();
  const queue: Step[] = [];
  const visit = (step: Step) => {
    if ((best.get(step.id)?.meters ?? Infinity) <= step.meters) {
      return;
    }
    best.set(step.id, step);
    queue.push(step);
  };
  const { segment, fraction } = target;
  for (const forward of [true, false]) {
    const meters = length(segment) * (forward ? fraction : 1 - fraction);
    if (meters && !permits(segment, forward)) {
      continue;
    }
    visit({
      id: forward ? segment.start.id : segment.end.id,
      meters,
      asphaltM: segment.asphalt ? meters : 0
    });
  }
  while (queue.length) {
    queue.sort((a, b) => b.meters - a.meters);
    const current = queue.pop()!;
    if (current !== best.get(current.id)) {
      continue;
    }
    for (const step of incoming.get(current.id) ?? []) {
      visit({
        id: step.id,
        meters: current.meters + step.meters,
        asphaltM: current.asphaltM + step.asphaltM
      });
    }
  }
  return (exit: Location): Route | undefined => {
    const edge = exit.segment;
    const size = length(edge);
    let nearest: Route | undefined;
    if (
      edge === segment &&
      (fraction === exit.fraction || permits(edge, fraction > exit.fraction))
    ) {
      const meters = size * Math.abs(fraction - exit.fraction);
      nearest = { meters, asphaltM: edge.asphalt ? meters : 0 };
    }
    for (const forward of [true, false]) {
      const rest = best.get(forward ? edge.end.id : edge.start.id);
      if (!rest) {
        continue;
      }
      const partial = size * (forward ? 1 - exit.fraction : exit.fraction);
      if (partial && !permits(edge, forward)) {
        continue;
      }
      const meters = rest.meters + partial;
      if (!nearest || meters < nearest.meters) {
        nearest = { meters, asphaltM: rest.asphaltM + (edge.asphalt ? partial : 0) };
      }
    }
    return nearest;
  };
};
