import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';
import { parse } from 'yaml';

import ponds from '@/data/places/hunting-ponds.geojson?raw';
import { parsePlaceGeometryFiles } from '@/lib/places/geometry';
import { mapRawPlace } from '@/lib/places/mapper';
import { RawPlaceSchema } from '@/lib/places/raw-schema';

import { walkingTargets } from '../walking';

const geometries = parsePlaceGeometryFiles({ 'hunting-ponds.geojson': ponds });

const place = (id: string) => {
  const source = readFileSync(`src/data/places/${id}.md`, 'utf8');
  return mapRawPlace(
    { id, data: RawPlaceSchema.parse(parse(source.split('---')[1]!)), body: '' },
    { geometry: geometries.get(id) }
  );
};

it('uses the current marker without a coordinate or slug allowlist', () => {
  const moved = { ...place('titanic'), slug: 'new', coordinates: { lng: 37.75, lat: 55.06 } };
  expect(walkingTargets([moved])).toMatchObject([
    { slug: 'new', point: [37.75, 55.06], extraM: 0 }
  ]);
  expect(walkingTargets(['forest-park', 'burzhuyka'].map(place)).map((t) => t.category)).toEqual([
    'park',
    'food'
  ]);
});

it('reads all shore paths from the place geometry without routing to a marker in water', () => {
  const pond = place('hunting-ponds');
  const paths = pond.geometry!.features.flatMap(({ geometry }) =>
    geometry.type === 'LineString' ? [geometry.coordinates] : []
  );
  const targets = walkingTargets([pond]);
  expect(targets.map((t) => t.point)).toEqual(paths.map((path) => path[0]));
  expect(targets.map((t) => Math.round(t.extraM))).toMatchInlineSnapshot(`
    [
      102,
      287,
    ]
  `);
  expect(walkingTargets([{ ...pond, geometry: undefined }])).toEqual([]);
});

it('changes the seasonal destination at Moscow midnight and respects closures', () => {
  const places = ['river-ski-trail', 'beach'].map(place);
  const at = (time: string) => walkingTargets(places, Date.parse(time)).map(({ slug }) => slug);
  expect([
    at('2026-05-31T20:59:59Z'),
    at('2026-05-31T21:00:00Z'),
    at('2026-09-01'),
    at('2026-12-28'),
    at('2027-03-01')
  ]).toMatchInlineSnapshot(`
    [
      [],
      [
        "beach",
      ],
      [],
      [
        "river-ski-trail",
      ],
      [],
    ]
  `);
  expect(
    walkingTargets([{ ...place('beach'), availability: 'closed' }], Date.parse('2026-07-01'))
  ).toEqual([]);
});

it('omits hidden places, construction, infrastructure and other map layers', () => {
  const playground = place('titanic');
  expect(
    walkingTargets(
      [
        { ...playground, showOnMap: false },
        { ...playground, status: 'underConstruction' },
        place('ktp-13'),
        place('greenwood-beach'),
        place('river-forest-lake'),
        place('river-dam')
      ],
      Date.parse('2026-07-01')
    )
  ).toEqual([]);
});
