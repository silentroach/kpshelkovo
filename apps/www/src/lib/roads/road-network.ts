import type { LocalRoad, LocalRoadEdge } from './local-types.ts';
import type {
  RoadNetwork,
  RoadNetworkNode,
  RoadNetworkNodeId,
  RoadNetworkWay
} from './road-network-types.ts';
import { axisFraction } from './routing.ts';
import type { RoadSnapshot } from './types.ts';

const osmNodeId = (id: number): RoadNetworkNodeId => `osm:${id}`;

export const buildRoadNetwork = (
  snapshot: RoadSnapshot,
  localRoads: readonly LocalRoad[]
): RoadNetwork => {
  const nodes = new Map<RoadNetworkNodeId, RoadNetworkNode>(
    snapshot.nodes.map(({ id, lon, lat, tags }) => [osmNodeId(id), { position: [lon, lat], tags }])
  );
  const ways = snapshot.ways.map(({ id, nodes, tags }): RoadNetworkWay => ({
    source: 'osm',
    id,
    nodes: nodes.map(osmNodeId),
    tags
  }));

  const joinEdge = (point: LocalRoadEdge, ref: RoadNetworkNodeId) => {
    const a = osmNodeId(point.nodes[0]);
    const b = osmNodeId(point.nodes[1]);
    const matches = ways.flatMap((way, i) =>
      way.source === 'osm'
        ? way.nodes.flatMap((id, j) => {
            const next = way.nodes[j + 1];
            return (id === a && next === b) || (id === b && next === a) ? [{ i, j }] : [];
          })
        : []
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one OSM edge ${a}–${b} for ${ref}, found ${matches.length}`);
    }
    const t = axisFraction(nodes.get(a)!.position, nodes.get(b)!.position, point.position);
    if (!t || t === 1) {
      throw new Error(`Check junction of ${ref} with ${a}–${b}`);
    }
    const { i, j } = matches[0]!;
    const way = ways[i]!;
    ways[i] = { ...way, nodes: way.nodes.toSpliced(j + 1, 0, ref) };
  };

  for (const road of localRoads) {
    const refs = road.points.map((point, index): RoadNetworkNodeId => {
      switch (point.kind) {
        case 'junction': {
          const ref = `junction:${point.id}` as const;
          const previous = nodes.get(ref)?.position;
          if (
            previous &&
            (previous[0] !== point.position[0] || previous[1] !== point.position[1])
          ) {
            throw new Error(`Inconsistent position for ${ref} on ${road.id}`);
          }
          nodes.set(ref, { position: point.position });
          return ref;
        }
        case 'osm': {
          const ref = osmNodeId(point.nodeId);
          if (!nodes.has(ref)) {
            throw new Error(`Local road ${road.id} references missing OSM node ${point.nodeId}`);
          }
          return ref;
        }
        case 'edge':
        case 'coordinate': {
          const ref = `local:${road.id}:${index}` as const;
          if (point.kind === 'edge') {
            joinEdge(point, ref);
          }
          nodes.set(ref, { position: point.position });
          return ref;
        }
        default: {
          const unhandled: never = point;
          return unhandled;
        }
      }
    });
    ways.push({ source: 'local', id: road.id, nodes: refs });
  }

  return { bounds: snapshot.bounds, nodes, ways };
};
