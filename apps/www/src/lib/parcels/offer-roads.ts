import asphalt from '@/data/road-sources/asphalt-areas.yaml?raw';
import local from '@/data/road-sources/local-roads.yaml?raw';
import osm from '@/data/road-sources/osm.json';
import { parseLocalRoads } from '@/lib/roads/local-mapper';
import { mapRoadSnapshot } from '@/lib/roads/mapper';
import { buildRoadNetwork } from '@/lib/roads/road-network';
import { routingSegments } from '@/lib/roads/routing-network';

export const offerRoads = routingSegments(
  buildRoadNetwork(mapRoadSnapshot(osm), parseLocalRoads(local)),
  asphalt
);
