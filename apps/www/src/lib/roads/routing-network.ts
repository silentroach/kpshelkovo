import { createLineClipper } from '@shelkovo/geo';

import type {
  EditorialPolygonCoordinates,
  EditorialPosition
} from '@/lib/geometry/editorial-types';
import { shelkovoBoundary } from '@/lib/territory/shelkovo';

import type { RoadNetwork } from './road-network-types';
import { createRoadSurfaceSplitter } from './road-surfaces';
import type { Direction, End, Segment } from './routing-types';

// A cut at a junction can leave a rounding remnant. Keep the original node there.
const coincident = ([x, y]: EditorialPosition, [u, v]: EditorialPosition) =>
  Math.hypot(x - u, y - v) <= 1e-12;

const direction = (oneway?: string): Direction => {
  switch (oneway) {
    case undefined:
    case 'no':
    case '0':
    case 'false':
      return 'both';
    case 'yes':
    case '1':
    case 'true':
      return 'forward';
    case '-1':
      return 'reverse';
    default:
      return 'none';
  }
};

const allowed = (tags: Readonly<Record<string, string>> | undefined, walk: boolean) => {
  if (!tags) {
    return true;
  }
  const permit = walk ? tags.foot : (tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle);
  return ['yes', 'permissive', 'designated', 'destination'].includes(
    permit ?? tags.access ?? 'yes'
  );
};

export const routingSegments = (
  network: RoadNetwork,
  asphalt: string,
  boundary: EditorialPolygonCoordinates = shelkovoBoundary
): readonly Segment[] => {
  // As on the map, clip and classify the original axes before any display offset.
  const clip = createLineClipper(boundary);
  const split = createRoadSurfaceSplitter(asphalt);
  const segments: Segment[] = [];
  for (const way of network.ways) {
    const tags = way.source === 'osm' ? way.tags : undefined;
    for (const [i, id] of way.nodes.entries()) {
      if (!i) {
        continue;
      }
      const previous = way.nodes[i - 1]!;
      const a = network.nodes.get(previous)!;
      const b = network.nodes.get(id)!;
      for (const line of clip([a.position, b.position])) {
        const from = line[0]!;
        const to = line.at(-1)!;
        const keepsA = coincident(from, a.position);
        const keepsB = coincident(to, b.position);
        // A gate outside the boundary must not block the remaining approach.
        const permitted = (walk: boolean) =>
          allowed(tags, walk) &&
          (!keepsA || (!a.tags?.barrier && allowed(a.tags, walk))) &&
          (!keepsB || (!b.tags?.barrier && allowed(b.tags, walk)));
        const drive = permitted(false) ? direction(tags?.oneway) : 'none';
        const walk = permitted(true) ? direction(tags?.['oneway:foot']) : 'none';
        const fragments = split(line).filter(
          ({ line: part }) => !coincident(part[0]!, part.at(-1)!)
        );
        let start: End = keepsA
          ? { id: previous, point: a.position }
          : { id: `entry:${segments.length}`, point: from };
        for (const [j, fragment] of fragments.entries()) {
          const last = j === fragments.length - 1;
          const end =
            last && keepsB
              ? { id, point: b.position }
              : {
                  id: `${last ? 'boundary' : 'surface'}:${segments.length}`,
                  point: last ? to : fragment.line.at(-1)!
                };
          segments.push({ start, end, asphalt: fragment.surface === 'asphalt', drive, walk });
          start = end;
        }
      }
    }
  }
  return segments;
};
