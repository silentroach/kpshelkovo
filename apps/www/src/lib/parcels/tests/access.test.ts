import { readSavedParcels } from '@shelkovo/parcels/read';
import { expect, it } from 'vitest';

import { createAccess } from '../access';
import { buildFrontages } from '../frontage';
import { mapRawParcel } from '../mapper';
import { buildOfferGeometry } from '../offer-geometry';
import type { CheckpointPlace } from '../offer-types';

const records = await readSavedParcels('../../data/parcels');
const site = buildOfferGeometry(
  records.map(({ path, data, body }) => mapRawParcel({ id: path.slice(0, -3), data, body }))
);
const network = buildFrontages(site);
const accessTo = (places: readonly CheckpointPlace[]) => createAccess(places, [], network);

const forest: CheckpointPlace = {
  slug: 'forest-checkpoint',
  name: 'Форест',
  status: 'existing',
  coordinates: { lng: 37.710948, lat: 55.064207 }
};
const village: CheckpointPlace = {
  slug: 'village-checkpoint',
  name: 'Вилладж',
  status: 'existing',
  coordinates: { lng: 37.72502, lat: 55.063757 }
};
const river: CheckpointPlace = {
  slug: 'river-checkpoint',
  name: 'Ривер',
  status: 'existing',
  coordinates: { lng: 37.753185, lat: 55.062661 }
};

it('reaches the Forest barrier from both sides of the entrance without backtracking', () => {
  const routes = accessTo([forest]);
  const atN3 = routes([37.71099055, 55.06397643]);
  expect(atN3.open?.meters).toBeCloseTo(28.7, 1);
  expect(atN3.walks[0]?.meters).toBe(atN3.open?.meters);
  expect(routes([37.7102601, 55.0638792]).open?.meters).toBeLessThan(70);
});

it('projects onto the road interior and only adds the final metres for a walking destination', () => {
  const start = [37.7248353, 55.0627487] as const;
  const end = [37.7248353, 55.0637487] as const;
  const road = buildFrontages(site, [
    {
      start: { id: 'a', point: start },
      end: { id: 'b', point: end },
      drive: 'forward',
      walk: 'both',
      asphalt: true
    }
  ]);
  const coordinates = { lng: start[0] + 0.0005, lat: start[1] + 0.0005 };
  const route = createAccess(
    [{ ...village, coordinates }],
    [
      {
        slug: 'stop',
        name: 'Stop',
        category: 'food',
        point: [coordinates.lng, coordinates.lat],
        extraM: 0
      }
    ],
    road
  );
  const fromStart = route(start);
  // Half a millidegree north minus the road offset, then half a millidegree east plus the offset.
  expect(fromStart.open?.meters).toBeCloseTo(52.6, 1);
  expect(fromStart.walks.map((w) => [w.slug, Math.round(w.meters)])).toEqual([
    [village.slug, 53],
    ['stop', 87]
  ]);
  expect(route(end).open).toBeUndefined();
});

it('adds the approach only to walks without inventing a driveway', () => {
  const routes = accessTo([forest]);
  const point = [37.7119607, 55.0642233] as const;
  const result = routes(undefined, { point, extraM: 8 });
  expect(result.open).toBeUndefined();
  expect(result.fullyPaved).toBe(false);
  expect(result.walks[0]?.meters).toBeCloseTo(routes(point).walks[0]!.meters + 8);
});

it('recomputes both modes on closure and ignores the planned gate', () => {
  const exit = [37.7248353, 55.0627487] as const;
  const open = accessTo([forest, village, river])(exit);
  const closed = accessTo([forest, { ...village, availability: 'closed' }, river])(exit);
  expect(open.open?.slug).toBe(village.slug);
  expect(closed.closed).toEqual(open.open);
  expect(closed.open?.slug).toBe(forest.slug);
  expect(closed.walks.map((w) => w.slug)).toEqual([village.slug, forest.slug]);
  expect(closed.walks[0]).toEqual({ ...open.walks[0], category: 'closed-checkpoint' });
  expect(accessTo([{ ...village, availability: 'closed' }])(exit).fullyPaved).toBe(false);
  expect(closed.fullyPaved).toBe(true);
  expect(accessTo([{ ...village, status: 'planned' }])(exit).open).toBeUndefined();
});

it('keeps a walk to a closed barrier even when vehicles cannot reach it', () => {
  const exit = [37.7248353, 55.0627487] as const;
  const access = createAccess(
    [{ ...village, availability: 'closed' }],
    [],
    buildFrontages(site, [
      {
        start: { id: 'exit', point: exit },
        end: { id: 'gate', point: [37.7249047, 55.0639007] },
        drive: 'none',
        walk: 'both',
        asphalt: false
      }
    ])
  )(exit);
  expect(access.closed).toBeUndefined();
  expect(access.walks).toMatchObject([{ slug: village.slug, category: 'closed-checkpoint' }]);
});

it('measures to the river gate along the bends in the dam', () => {
  const access = accessTo([river]);
  const { open } = access([37.74661372, 55.06068091]);
  expect(open?.meters).toBeCloseTo(743, 0);
  expect(open?.gravelM).toBe(open?.meters);
  expect(access().open).toBeUndefined();
  expect(access([37.74, 55.06]).open).toBeUndefined();
});

it('follows moved checkpoint coordinates independently of the slug and rejects ambiguous exits', () => {
  const west = [37.72991712, 55.0611592] as const;
  const access = accessTo([{ ...forest, coordinates: river.coordinates }]);
  expect(access(west).open?.meters).toBeCloseTo(accessTo([river])(west).open!.meters);
  expect(access(west).open?.meters).not.toBe(accessTo([forest])(west).open?.meters);
  expect(access([37.73024945, 55.06181901]).walks).toEqual([]);
});

it('selects the closest approach in each category before rounding and adds the final walk', () => {
  const point = [37.73840813, 55.060106] as const;
  const access = createAccess(
    [],
    [
      { point, slug: 'a', name: 'A', category: 'food', extraM: 4 },
      { point, slug: 'b', name: 'B', category: 'food', extraM: 3 },
      { point, slug: 'c', name: 'C', category: 'trail', extraM: 2 }
    ],
    network
  );
  const walks = access(point).walks;
  expect(walks.map((w) => w.slug)).toEqual(['c', 'b']);
  expect(walks[1]!.meters - walks[0]!.meters).toBeCloseTo(1);
});
