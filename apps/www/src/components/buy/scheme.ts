import type { LabelBox, Point, Rings, SideLabel } from './scheme-types';
import type { BuyRow } from './types';

export const schemeColors = {
  shf: '#277456',
  shv: '#b76a26',
  shp: '#97607a',
  shr: '#337697'
};

const metres = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
export const lengthLabel = (value: number) => metres.format(value);

function bounds(points: readonly Point[]) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  return { x: left + width / 2, y: top + height / 2, width, height };
}

const path = (rings: Rings) =>
  rings
    .map(
      (ring) =>
        `M${ring
          .slice(1)
          .map(([x, y]) => `${+x.toFixed(2)},${+y.toFixed(2)}`)
          .join(' ')}Z`
    )
    .join('');

export function silhouette(rings: Rings, size?: number) {
  const { x, y, width, height } = bounds(rings.flat());
  const span = (size ?? Math.max(width, height)) * 1.15;
  return {
    viewBox: `${x - span / 2} ${-y - span / 2} ${span} ${span}`,
    d: path(rings)
  };
}

// Use the same even-odd rule as the SVG, including holes and detached contours.
function inside(rings: Rings, x: number, y: number) {
  let hit = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1]!;
      const [c, d] = ring[i]!;
      if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) {
        hit = !hit;
      }
    }
  }
  return hit;
}

const overlaps = (boxes: readonly LabelBox[], { x, y, rx, ry }: LabelBox) =>
  boxes.some((box) => Math.abs(x - box.x) < rx + box.rx && Math.abs(y - box.y) < ry + box.ry);

function dimensions(scheme: BuyRow['scheme'], project: (point: Point) => Point, rings: Rings) {
  const labels: SideLabel[] = [];
  const sides = [...scheme.sides].sort((a, b) => b.lengthM - a.lengthM);
  for (const { start, end, lengthM } of sides) {
    const [a, b] = project(start);
    const [c, d] = project(end);
    const length = Math.hypot(c - a, d - b);
    if (length < 26 || labels.length === 8) {
      break;
    }
    const dx = (c - a) / length;
    const dy = (d - b) / length;
    const mx = (a + c) / 2;
    const my = (b + d) / 2;
    const offset = inside(rings, mx + dy, my - dx) ? -13 : 13;
    const x = mx + dy * offset;
    const y = my - dx * offset;
    const text = lengthLabel(lengthM);
    const radius = text.length * 3.9 + 3;
    const rx = radius * Math.abs(dx) + 9 * Math.abs(dy);
    const ry = radius * Math.abs(dy) + 9 * Math.abs(dx);
    const box = { x, y, rx, ry };
    if (overlaps(labels, box) || inside(rings, x, y)) {
      continue;
    }
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    labels.push({
      ...box,
      text,
      angle: angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle
    });
  }
  return labels;
}

const fits = (rings: Rings, { x, y, rx, ry }: LabelBox) =>
  inside(rings, x - rx, y - ry) &&
  inside(rings, x + rx, y - ry) &&
  inside(rings, x - rx, y + ry) &&
  inside(rings, x + rx, y + ry);

// Sample the visible contour, not the full parcel beyond the SVG mask. Include
// the fade in the search so even a narrow sliver can keep its number.
function neighborLabel(rings: Rings, text: string, boxes: readonly LabelBox[]) {
  const rx = text.length * 3.6 + 1;
  const ry = 8;
  const frame = bounds(rings.flat());
  const candidates: LabelBox[] = [];
  let sumX = 0;
  let sumY = 0;
  let weight = 0;
  for (
    let x = Math.max(-156, frame.x - frame.width / 2) + rx;
    x <= Math.min(156, frame.x + frame.width / 2) - rx;
    x += 3
  ) {
    for (
      let y = Math.max(-108, frame.y - frame.height / 2) + ry;
      y <= Math.min(108, frame.y + frame.height / 2) - ry;
      y += 3
    ) {
      if (!inside(rings, x, y)) {
        continue;
      }
      // The mask fades around ±136 by ±90. Give its fringe less weight.
      const visibility = Math.abs(x) <= 136 && Math.abs(y) <= 90 ? 1 : 0.2;
      sumX += x * visibility;
      sumY += y * visibility;
      weight += visibility;
      const box = { x, y, rx, ry };
      if (!overlaps(boxes, box) && fits(rings, box)) {
        candidates.push(box);
      }
    }
  }
  if (!candidates.length) {
    return;
  }
  const cx = sumX / weight;
  const cy = sumY / weight;
  let best: LabelBox | undefined;
  let bestScore = Infinity;
  const margin = 10;
  for (const box of candidates) {
    const { x, y } = box;
    const offset = Math.hypot(x - cx, y - cy);
    if (offset >= bestScore) {
      continue;
    }
    // Prefer a clear margin, relaxing it only when the fragment is too small.
    let padding = margin;
    while (padding > 0) {
      const padded = { x, y, rx: rx + padding, ry: ry + padding };
      // Dimension boxes already include the halo and space around rotated text.
      const gap = { x, y, rx: rx + padding / 2, ry: ry + padding / 2 };
      if (
        Math.abs(x) + padded.rx <= 146 &&
        Math.abs(y) + padded.ry <= 102 &&
        !overlaps(boxes, gap) &&
        fits(rings, padded)
      ) {
        break;
      }
      padding -= 2;
    }
    const score = offset + 2 * (margin - padding);
    if (score < bestScore) {
      best = box;
      bestScore = score;
    }
  }
  return best;
}

export function schemeLayout(scheme: BuyRow['scheme']) {
  const { x, y, width, height } = bounds(scheme.rings.flat());
  const scale = Math.min(194 / width, 124 / height);
  const project = ([east, north]: Point): Point => [(east - x) * scale, (y - north) * scale];
  const rings = scheme.rings.map((ring) => ring.map(project));
  const measures = dimensions(scheme, project, rings);
  const boxes: LabelBox[] = [...measures];
  const frame = rings.flat();
  const neighbors = scheme.neighbors.map((neighbor) => {
    const projected = neighbor.rings.map((ring) => ring.map(project));
    for (const [a, b] of projected.flat()) {
      frame.push([Math.max(-144, Math.min(144, a)), Math.max(-108, Math.min(108, b))]);
    }
    const text = neighbor.code.slice(4);
    const label = neighborLabel(projected, text, boxes);
    if (label) {
      boxes.push(label);
    }
    return {
      code: neighbor.code,
      status: neighbor.status,
      d: path(projected),
      label,
      text
    };
  });
  for (const box of boxes) {
    frame.push([box.x - box.rx, box.y - box.ry], [box.x + box.rx, box.y + box.ry]);
  }
  const visible = bounds(frame);
  const left = visible.x - 160;
  const top = visible.y - visible.height / 2 - 3;
  return {
    viewBox: `${left} ${top} 320 ${visible.height + 6}`,
    d: path(rings),
    vertices: rings.flatMap((ring) => ring.slice(1)),
    area: fits(rings, { x: 0, y: 0, rx: 26, ry: 11 }) ? ([0, 0] as const) : project(scheme.labelM),
    measures,
    neighbors
  };
}
