import type { BuyRow } from '@/components/buy/data/types';
import { bounds, intersectsBox, mask, schemeFrame } from '@/lib/parcels/scheme-frame';

import type { LabelBox, Point, Rings, SideLabel } from './scheme-types';

export const schemeColors = {
  shf: '#277456',
  shv: '#b76a26',
  shp: '#97607a',
  shr: '#337697'
};

const metres = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
export const lengthLabel = (value: number) => metres.format(value);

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

function dimensions(
  scheme: BuyRow['scheme'],
  project: (point: Point) => Point,
  rings: Rings,
  roads: NonNullable<BuyRow['scheme']['roads']>,
  roadWidth: number,
  area: Point
) {
  const labels: SideLabel[] = [];
  const areaBox = { x: area[0], y: area[1], rx: 27, ry: 13 };
  const touchesRoad = ({ x, y, rx, ry }: LabelBox) =>
    roads.some((road) => intersectsBox(road, x, y, rx + roadWidth / 2, ry + roadWidth / 2));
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
    const radius = text.length * 3 + 2;
    const rx = radius * Math.abs(dx) + 7 * Math.abs(dy);
    const ry = radius * Math.abs(dy) + 7 * Math.abs(dx);
    const outside = { x, y, rx, ry };
    let box = outside;
    if (touchesRoad(outside)) {
      // Leave room for the vertex, and try either end if the area covers the midpoint.
      const travel = Math.max(0, length / 2 - radius - 6);
      for (const shift of [0, travel, -travel]) {
        const cx = mx - dy * offset + dx * shift;
        const cy = my + dx * offset + dy * shift;
        const candidate = { x: cx, y: cy, rx, ry };
        if (overlaps([...labels, areaBox], candidate)) {
          continue;
        }
        // The axis-aligned box of rotated text can cross a sloping side.
        if (
          [-radius, radius].every((u) =>
            [-7, 7].every((v) => inside(rings, cx + u * dx + v * dy, cy + u * dy - v * dx))
          )
        ) {
          box = candidate;
          break;
        }
      }
    }
    if (box === outside && (overlaps(labels, box) || inside(rings, x, y))) {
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

const fade = { x: -135, y: -95, width: 270, height: 190 };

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
    let x = Math.max(mask.x, frame.x - frame.width / 2) + rx;
    x <= Math.min(-mask.x, frame.x + frame.width / 2) - rx;
    x += 3
  ) {
    for (
      let y = Math.max(mask.y, frame.y - frame.height / 2) + ry;
      y <= Math.min(-mask.y, frame.y + frame.height / 2) - ry;
      y += 3
    ) {
      if (!inside(rings, x, y)) {
        continue;
      }
      const visibility = Math.abs(x) <= -fade.x && Math.abs(y) <= -fade.y ? 1 : 0.2;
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

// Leave a clear strip between the fully faded map and each 18px capital.
export const directions = [
  { text: 'С', x: 0, y: -124 },
  { text: 'В', x: 164, y: 0 },
  { text: 'Ю', x: 0, y: 124 },
  { text: 'З', x: -164, y: 0 }
];

const compass = [
  ['С', 'Север'],
  ['СВ', 'Северо-восток'],
  ['В', 'Восток'],
  ['ЮВ', 'Юго-восток'],
  ['Ю', 'Юг'],
  ['ЮЗ', 'Юго-запад'],
  ['З', 'Запад'],
  ['СЗ', 'Северо-запад']
] as const;

function forestLayout(scheme: BuyRow['scheme'], project: (point: Point) => Point) {
  const { forest } = scheme;
  if (!forest) {
    return;
  }
  const totals = new Map<number, number>();
  for (const { side, lengthM } of forest.contacts) {
    totals.set(side, (totals.get(side) ?? 0) + lengthM);
  }
  const groups = new Map<number, number[]>();
  for (const [side, lengthM] of totals) {
    const {
      start: [x, y],
      end: [a, b],
      lengthM: length
    } = scheme.sides[side]!;
    // Pick the outward normal in east/north coordinates, regardless of ring winding.
    const east = (y - b) / length;
    const north = (a - x) / length;
    const inward = inside(scheme.rings, (x + a) / 2 + east * 0.1, (y + b) / 2 + north * 0.1);
    const bearing = Math.round((Math.atan2(east, north) * 4) / Math.PI);
    const index = (bearing + (inward ? 4 : 8)) % 8;
    const lengths = groups.get(index) ?? [];
    lengths.push(lengthM);
    groups.set(index, lengths);
  }
  return {
    d: path(forest.rings.map((ring) => ring.map(project))),
    edge: forest.contacts.map(({ start, end }) => `M${project(start)}L${project(end)}`).join(''),
    boundaries: Array.from(groups, ([index, lengths]) => {
      const [direction, title] = compass[index]!;
      return { direction, title, lengths };
    })
  };
}

export function schemeLayout(scheme: BuyRow['scheme']) {
  const { x, y, scale } = schemeFrame(scheme.rings);
  const project = ([east, north]: Point): Point => [(east - x) * scale, (y - north) * scale];
  const rings = scheme.rings.map((ring) => ring.map(project));
  // Symbolic carriageway width, bounded for legibility at either scale.
  const roadWidth = Math.min(24, Math.max(12, 5.25 * scale));
  const roads = (scheme.roads ?? []).map(({ start, end, asphalt }) => ({
    start: project(start),
    end: project(end),
    asphalt
  }));
  // Fill the outer corner of a bend without extending dead ends or moving surface cuts.
  const ends = new Set<string>();
  const junctions = new Map<string, { readonly point: Point; readonly asphalt: boolean }>();
  for (const { start, end, asphalt } of roads) {
    for (const point of [start, end]) {
      const key = point.join(',');
      if (ends.has(key)) {
        junctions.set(key, { point, asphalt });
      }
      ends.add(key);
    }
  }
  const area: Point = fits(rings, { x: 0, y: 0, rx: 26, ry: 11 }) ? [0, 0] : project(scheme.labelM);
  const measures = dimensions(scheme, project, rings, roads, roadWidth, area);
  const boxes: LabelBox[] = [...measures];
  const layout = (neighbor: BuyRow['scheme']['neighbors'][number]) => {
    const projected = neighbor.rings.map((ring) => ring.map(project));
    const text = neighbor.code.slice(4);
    const label = neighborLabel(projected, text, boxes);
    if (label) {
      boxes.push(label);
    }
    return {
      code: neighbor.code,
      available: neighbor.available,
      status: neighbor.status,
      wooded: neighbor.wooded,
      d: path(projected),
      label,
      text
    };
  };
  const neighbors = scheme.neighbors.map(layout);
  const surroundings = scheme.surroundings?.map(layout) ?? [];
  return {
    viewBox: '-176 -136 352 272',
    mask,
    fade,
    forest: forestLayout(scheme, project),
    roadWidth,
    junctions: [...junctions.values()],
    roads,
    d: path(rings),
    vertices: rings.flatMap((ring) => ring.slice(1)),
    area,
    measures,
    neighbors,
    plots: [...neighbors, ...surroundings]
  };
}
