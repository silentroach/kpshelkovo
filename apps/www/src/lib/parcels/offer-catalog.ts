import type { Place } from '@/lib/places/types';
import { forestPolygons } from '@/lib/territory/forest';

import { createAccess } from './access';
import { buildForest } from './forest';
import { createForestWalk } from './forest-walk';
import { buildFrontages } from './frontage';
import { buildOfferGeometry } from './offer-geometry';
import { compareParcelOffers, selectParcelOffers, similarLand } from './offers';
import { intersectsBox, mask, schemeFrame } from './scheme-frame';
import type { ParcelsDataset } from './types';
import { walkingTargets } from './walking';

export const buildParcelCatalog = (dataset: ParcelsDataset, places: readonly Place[]) => {
  const positions = selectParcelOffers(dataset);
  const active = new Set(positions.map(({ parcel }) => parcel.code));
  const groups = similarLand(positions);
  const comparisons = compareParcelOffers(positions, groups);
  const site = buildOfferGeometry(dataset.parcels);
  const { byCode: geometryByCode } = site;
  const frontages = buildFrontages(site);
  const forest = buildForest(
    forestPolygons.map((polygon) => polygon.map((ring) => ring.map(site.project)))
  );
  const forestWalk = createForestWalk(frontages);
  const gates = places.filter((place) => place.showOnMap && place.category === 'entrance');
  const routes = createAccess(gates, walkingTargets(places), frontages);
  const outline = (code: string) => ({
    code,
    wooded: dataset.byCode.get(code)!.features.includes('forest_plot') || undefined,
    available: active.has(code),
    status: dataset.listings?.has(code) ? undefined : dataset.byCode.get(code)!.status,
    rings: geometryByCode.get(code)!.rings
  });
  const cards = dataset.parcels.map((parcel) => {
    const code = parcel.code;
    const geometry = geometryByCode.get(code)!;
    const frontage = frontages.frontage(code);
    const {
      open,
      closed,
      fullyPaved,
      walks: destinations
    } = routes(frontage.exit, frontage.walkApproach);
    const neighbors = geometry.neighbors.map(({ code }) => outline(code));
    const { x, y, scale } = schemeFrame(geometry.rings);
    const rx = mask.width / (2 * scale);
    const ry = mask.height / (2 * scale);
    const { scheme, path } = forest(geometry, x, y, rx, ry);
    const meters = path && forestWalk(geometry, frontage, path.start, path.end);
    const walks = meters
      ? [
          ...destinations,
          { name: 'Опушка леса', slug: 'forest-edge', category: 'forest-edge', meters }
        ].sort((a, b) => a.meters - b.meters)
      : destinations;
    const adjacent = new Set(neighbors.map(({ code }) => code));
    const surroundings = [];
    for (const [other, shape] of geometryByCode) {
      if (other === code || adjacent.has(other)) {
        continue;
      }
      if (shape.sides.some((side) => intersectsBox(side, x, y, rx, ry))) {
        surroundings.push(outline(other));
      }
    }
    return {
      parcel: {
        code,
        aliases: parcel.aliases,
        status: parcel.status,
        part: parcel.part,
        features: parcel.features,
        areaM2: parcel.areaM2,
        cadastralNumbers: parcel.cadastralParts.map((part) => part.cadastralNumber)
      },
      access: {
        perimeterM: frontage.perimeterM,
        roadM: frontage.roadM,
        asphaltM: frontage.asphaltM,
        fullyPaved,
        walks
      },
      scheme: {
        forest: scheme,
        roads: frontage.roads,
        rings: geometry.rings,
        labelM: geometry.labelM,
        sides: geometry.sides,
        sharedBoundaryM: geometry.sharedBoundaryM,
        neighbors,
        surroundings,
        soldCount: neighbors.filter(({ status }) => status === 'sold').length
      },
      checkpoints: { open, closed }
    };
  });
  const byCode = new Map(cards.map((card) => [card.parcel.code, card]));
  const offers = positions.map((position) => {
    const code = position.parcel.code;
    const card = byCode.get(code)!;
    const comparison = comparisons.get(code);
    return {
      ...position,
      comparison,
      similarCodes: comparison ? undefined : groups.get(code)?.map(({ parcel }) => parcel.code),
      access: card.access,
      scheme: card.scheme,
      checkpoints: card.checkpoints
    };
  });
  return { cards, offers };
};
