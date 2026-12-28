import type { NormalOffset, Road, SchemeAxis, Segment } from './frontage-types';
import type { OfferPoint, OpenSide } from './offer-geometry-types';

const parallel = Math.cos((5 * Math.PI) / 180);

const correction = (
  { start, end }: Segment,
  sides: readonly OpenSide[]
): NormalOffset | undefined => {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (!length) {
    return;
  }
  const nx = -dy / length;
  const ny = dx / length;
  const sections = [0.25, 0.5, 0.75].map((t) => ({
    at: length * t,
    left: Infinity,
    right: Infinity
  }));
  for (const side of sides) {
    const sx = side.end[0] - side.start[0];
    const sy = side.end[1] - side.start[1];
    const along = sx * ny - sy * nx;
    if (Math.abs(along) < parallel * side.lengthM) {
      continue;
    }
    const x = side.start[0] - start[0];
    const y = side.start[1] - start[1];
    const from = x * ny - y * nx;
    for (const section of sections) {
      const t = (section.at - from) / along;
      if (t < 0 || t > 1) {
        continue;
      }
      const distance = (x + t * sx) * nx + (y + t * sy) * ny;
      if (distance > 0) {
        section.left = Math.min(section.left, distance);
      } else {
        section.right = Math.min(section.right, -distance);
      }
    }
  }
  const offsets = sections
    .filter(({ left, right }) => left + right >= 8 && left + right <= 14)
    .map(({ left, right }) => (left - right) / 2)
    .sort((a, b) => a - b);
  if (offsets.length < 2 || offsets.at(-1)! - offsets[0]! > 0.5) {
    return;
  }
  const offset = offsets.length === 3 ? offsets[1]! : (offsets[0]! + offsets[1]!) / 2;
  if (Math.abs(offset) <= 2.5) {
    return { nx, ny, offset };
  }
};

// Fit one displacement to the incident normals. For a dead end or nearly
// parallel streets only the transverse component is determined.
const move = ([x, y]: OfferPoint, offsets: readonly NormalOffset[]): OfferPoint | undefined => {
  let xx = 0;
  let xy = 0;
  let yy = 0;
  let a = 0;
  let b = 0;
  for (const { nx, ny, offset } of offsets) {
    xx += nx * nx;
    xy += nx * ny;
    yy += ny * ny;
    a += nx * offset;
    b += ny * offset;
  }
  const det = xx * yy - xy * xy;
  const dx = det < 0.01 ? a / offsets.length : (yy * a - xy * b) / det;
  const dy = det < 0.01 ? b / offsets.length : (xx * b - xy * a) / det;
  if (
    Math.hypot(dx, dy) <= 3 &&
    offsets.every(({ nx, ny, offset }) => Math.abs(dx * nx + dy * ny - offset) <= 0.5)
  ) {
    return [x + dx, y + dy];
  }
};

export const centerSchemeRoads = (
  roads: readonly Road[],
  sides: readonly OpenSide[],
  blocked: (a: OfferPoint, b: OfferPoint) => boolean,
  cuts: ReadonlySet<OfferPoint>
) => {
  // Routing emits surface fragments in order. A change of surface isn't a bend.
  const axes: SchemeAxis[] = [];
  for (const { start, end } of roads) {
    const previous = axes.at(-1);
    if (previous?.end === start && cuts.has(start)) {
      axes[axes.length - 1] = { start: previous.start, end, cuts: [...previous.cuts, start] };
    } else {
      axes.push({ start, end, cuts: [] });
    }
  }
  const constraints = new Map<OfferPoint, NormalOffset[]>();
  for (const road of axes) {
    const offset = correction(road, sides);
    if (offset) {
      for (const node of [road.start, road.end]) {
        const list = constraints.get(node) ?? [];
        list.push(offset);
        constraints.set(node, list);
      }
    }
  }
  const moved = new Map<OfferPoint, OfferPoint>();
  for (const [node, offsets] of constraints) {
    const point = move(node, offsets);
    if (point) {
      moved.set(node, point);
    }
  }
  const position = (node: OfferPoint) => moved.get(node) ?? node;
  // Reverting a junction also changes its other branches. Recheck until stable.
  let previous;
  do {
    previous = moved.size;
    for (const { start, end } of axes) {
      const a = position(start);
      const b = position(end);
      if (a === start && b === end) {
        continue;
      }
      const forward = (b[0] - a[0]) * (end[0] - start[0]) + (b[1] - a[1]) * (end[1] - start[1]);
      if (forward <= 0 || blocked(a, b)) {
        moved.delete(start);
        moved.delete(end);
      }
    }
  } while (moved.size < previous);
  for (const { start, end, cuts } of axes) {
    const a = position(start);
    const b = position(end);
    if (a === start && b === end) {
      continue;
    }
    for (const cut of cuts) {
      const t =
        Math.hypot(cut[0] - start[0], cut[1] - start[1]) /
        Math.hypot(end[0] - start[0], end[1] - start[1]);
      moved.set(cut, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return roads.map(({ start, end, asphalt }) => ({
    start: position(start),
    end: position(end),
    asphalt
  }));
};
