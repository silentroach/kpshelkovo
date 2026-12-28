import { parse } from 'yaml';

import { RawLocalRoadsSchema, type RawLocalRoads } from './local-raw-schema.ts';
import type { LocalRoad, LocalRoadPoint } from './local-types.ts';

const mapLocalRoads = (roads: RawLocalRoads): readonly LocalRoad[] => {
  const ids = new Set<string>();
  return roads.map(({ id, points }) => {
    if (ids.has(id)) {
      throw new Error(`Duplicate local road ID: ${id}`);
    }
    ids.add(id);
    return {
      id,
      points: points.map((point): LocalRoadPoint => {
        if (!Array.isArray(point)) {
          return 'osm_edge' in point
            ? { kind: 'edge', nodes: point.osm_edge, position: point.position }
            : { kind: 'osm', nodeId: point.osm_node };
        }
        return point.length === 3
          ? { kind: 'junction', id: point[0], position: [point[1], point[2]] }
          : { kind: 'coordinate', position: point };
      })
    };
  });
};

export const parseLocalRoads = (yaml: string): readonly LocalRoad[] =>
  mapLocalRoads(RawLocalRoadsSchema.parse(parse(yaml)));
