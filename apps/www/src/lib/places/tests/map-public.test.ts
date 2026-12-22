import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  fromPublicEditorialGeometry,
  getPlaceBounds
} from '@/components/places/place-map-geometry';
import { parseEditorialGeometry } from '@/lib/geometry/editorial-mapper';
import { toPublicEditorialGeometry } from '@/lib/geometry/editorial-public';
import { EditorialPublicGeometrySchema } from '@/lib/geometry/editorial-public-schema';

import { parsePlaceGeometryFiles } from '../geometry';
import { isPlaceLayerVisible } from '../map-layers';
import { buildPlaceMapPublicPayload } from '../map-public';
import { PlaceMapPublicPayloadSchema } from '../map-public-schema';
import { selectMapPlaces } from '../map-selection';
import { buildPlacesMarkdown } from '../markdown';
import type { Place } from '../types';

const pondSource = readFileSync(
  new URL('../../../data/places/hunting-ponds.geojson', import.meta.url),
  'utf8'
);
const pondGeometry = parsePlaceGeometryFiles({ 'hunting-ponds.geojson': pondSource }).get(
  'hunting-ponds'
);
if (!pondGeometry) {
  throw new Error('pond sidecar missing');
}

const place: Place = {
  showOnMap: true,
  slug: 'hunting-ponds',
  name: 'Охотничьи пруды',
  category: 'water',
  marker: 'fish',
  status: 'existing',
  mapPreview: 'square',
  summary: 'Два пруда на территории Шелково',
  body: 'Описание места.',
  mentions: [],
  coordinates: { lat: 55.05717, lng: 37.744987 },
  geometry: pondGeometry,
  mapUrl: 'https://yandex.ru/maps/example',
  openingHours: {
    description: 'Ежедневно с 10:00 до 20:00',
    periods: [
      {
        days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        opensAt: '10:00',
        closesAt: '20:00'
      }
    ]
  },
  url: '/map/hunting-ponds/',
  markdownUrl: '/map/hunting-ponds/index.md',
  canonical: 'https://kpshelkovo.online/map/hunting-ponds/'
};

describe('place map public DTO', () => {
  it('publishes closure independently and rejects hours for a closed place', () => {
    const closed = buildPlaceMapPublicPayload([
      { ...place, availability: 'closed', openingHours: undefined }
    ]).places[0]!;
    expect({
      availability: closed.availability,
      status: closed.status,
      hours: closed.opening_hours
    }).toMatchInlineSnapshot(`
      {
        "availability": "closed",
        "hours": undefined,
        "status": "existing",
      }
    `);
    const hours = buildPlaceMapPublicPayload([place]).places[0]?.opening_hours;
    expect(
      PlaceMapPublicPayloadSchema.safeParse({
        places: [{ ...closed, opening_hours: hours }]
      }).success
    ).toBe(false);
    expect(JSON.stringify(buildPlaceMapPublicPayload([place]))).not.toContain('availability');
  });
  it('rejects the retired infrastructure layer in the public format', () => {
    const payload = buildPlaceMapPublicPayload([place]);
    expect(
      PlaceMapPublicPayloadSchema.safeParse({
        places: [{ ...payload.places[0], mapLayer: 'infrastructure' }]
      }).success
    ).toBe(false);
  });

  it.each(['infra', 'club'] as const)(
    'publishes %s while keeping it out of the initial frame',
    (mapLayer) => {
      const infrastructure: Place = {
        ...place,
        slug: 'ktp-16',
        markdownUrl: '/map/ktp-16/index.md',
        mapLayer,
        coordinates: { lat: 0, lng: 0 }
      };
      const places = selectMapPlaces([place, infrastructure]);
      const initialPlaces = places.filter((item) => isPlaceLayerVisible(item));
      expect(
        buildPlaceMapPublicPayload(places).places.map(({ slug, mapLayer }) => ({ slug, mapLayer }))
      ).toEqual([
        { slug: place.slug, mapLayer: undefined },
        { slug: infrastructure.slug, mapLayer }
      ]);
      expect(getPlaceBounds(initialPlaces)).toEqual(getPlaceBounds([place]));
      expect(buildPlacesMarkdown(places)).toContain('/map/ktp-16/');
      expect(getPlaceBounds([infrastructure].filter((item) => isPlaceLayerVisible(item)))).toEqual(
        getPlaceBounds([])
      );
    }
  );

  it('validates the prepared payload before publishing it', () => {
    expect(() =>
      buildPlaceMapPublicPayload([{ ...place, coordinates: { lat: 91, lng: 0 } }])
    ).toThrow(/coordinates/u);
  });

  it.each([
    { case: 'legacy object', coordinates: { lng: 37.716242, lat: 55.060526 } },
    { case: 'one element', coordinates: [37.716242] },
    { case: 'three elements', coordinates: [37.716242, 55.060526, 0] },
    { case: 'string longitude', coordinates: ['37.716242', 55.060526] },
    { case: 'longitude over 180', coordinates: [181, 55.060526] },
    { case: 'longitude under -180', coordinates: [-181, 55.060526] },
    { case: 'latitude over 90', coordinates: [37.716242, 91] },
    { case: 'latitude under -90', coordinates: [37.716242, -91] },
    { case: 'infinite longitude', coordinates: [Infinity, 55.060526] },
    { case: 'NaN latitude', coordinates: [37.716242, NaN] }
  ])('rejects a published point with $case', ({ coordinates }) => {
    const payload = buildPlaceMapPublicPayload([place]);
    const result = PlaceMapPublicPayloadSchema.safeParse({
      places: [{ ...payload.places[0], coordinates }]
    });
    expect(result.error?.issues[0]?.path.slice(0, 3)).toEqual(['places', 0, 'coordinates']);
  });

  it('accepts the inclusive longitude and latitude limits', () => {
    const places = buildPlaceMapPublicPayload([
      { ...place, coordinates: { lng: -180, lat: 90 } },
      { ...place, coordinates: { lng: 180, lat: -90 } }
    ]).places;
    expect(places[0]?.coordinates).toEqual([-180, 90]);
    expect(places[1]?.coordinates).toEqual([180, -90]);
  });

  it('limits the map point without changing the source', () => {
    const coordinates = { lat: 55.06070312345, lng: 37.74689498765 };
    const publicPoint = buildPlaceMapPublicPayload([{ ...place, coordinates }]).places[0]
      ?.coordinates;

    expect({ publicPoint, source: coordinates }).toMatchInlineSnapshot(`
      {
        "publicPoint": [
          37.74689499,
          55.06070312,
        ],
        "source": {
          "lat": 55.06070312345,
          "lng": 37.74689498765,
        },
      }
    `);
  });

  it.each([undefined, 'Вход со двора.'])(
    'serializes periods with optional explanation %s',
    (description) => {
      const payload = buildPlaceMapPublicPayload([
        {
          ...place,
          openingHours: {
            description,
            periods: [{ days: ['mon'], opensAt: '09:00', closesAt: '13:00' }]
          }
        }
      ]);
      const serialized = JSON.stringify(payload);
      const hours = JSON.parse(serialized).places[0]?.opening_hours;
      expect(hours?.description).toBe(description);
      expect(hours?.periods).toMatchInlineSnapshot(`
      [
        {
          "closes_at": "13:00",
          "days": [
            "mon",
          ],
          "opens_at": "09:00",
        },
      ]
    `);
      expect(serialized.includes('"description":')).toBe(Boolean(description));
    }
  );

  it('uses the same visible selection for JSON and Markdown, including an empty map', () => {
    const hidden = { ...place, slug: 'hidden', name: 'Hidden place', showOnMap: false };
    expect(selectMapPlaces([hidden, place])).toEqual([place]);
    expect(buildPlaceMapPublicPayload([hidden, place])).toEqual(
      buildPlaceMapPublicPayload([place])
    );
    expect(buildPlacesMarkdown([hidden, place])).toBe(buildPlacesMarkdown([place]));
    expect(buildPlaceMapPublicPayload([hidden])).toEqual({ places: [] });
    expect(buildPlacesMarkdown([hidden])).toBe(buildPlacesMarkdown([]));
  });

  it('frames visible domain points without hidden places or extra geometry', () => {
    const hidden: Place = {
      ...place,
      slug: 'hidden',
      showOnMap: false,
      coordinates: { lng: -100, lat: -50 }
    };
    const outside: Place = { ...place, slug: 'outside', coordinates: { lng: 2.35, lat: 48.85 } };
    const places = [hidden, place, outside];
    const bounds = getPlaceBounds(selectMapPlaces(places));

    expect(bounds).toEqual(getPlaceBounds([place, outside]));
    expect(getPlaceBounds(selectMapPlaces([hidden]))).toEqual(getPlaceBounds([]));
    expect(getPlaceBounds([place])).toEqual(getPlaceBounds([{ coordinates: place.coordinates }]));
  });
  it('keeps all existing public place fields apart from geometry', () => {
    const { geometry, ...item } = buildPlaceMapPublicPayload([place]).places[0]!;
    expect(geometry?.type).toBe('FeatureCollection');
    expect(item).toMatchInlineSnapshot(`
      {
        "availability": undefined,
        "coordinates": [
          37.744987,
          55.05717,
        ],
        "html_url": "https://kpshelkovo.online/map/hunting-ponds/",
        "mapLayer": undefined,
        "marker": "fish",
        "name": "Охотничьи пруды",
        "opening_hours": {
          "description": "Ежедневно с 10:00 до 20:00",
          "periods": [
            {
              "closes_at": "20:00",
              "days": [
                "mon",
                "tue",
                "wed",
                "thu",
                "fri",
                "sat",
                "sun",
              ],
              "opens_at": "10:00",
            },
          ],
        },
        "slug": "hunting-ponds",
        "status": "existing",
        "status_label": undefined,
      }
    `);
  });

  it('publishes prepared pond coordinates and explicit styling without expansion instructions', () => {
    const geometry = buildPlaceMapPublicPayload([place]).places[0]?.geometry;
    const parsed = EditorialPublicGeometrySchema.parse(JSON.parse(JSON.stringify(geometry)));
    const feature = parsed.features.find((item) => item.id === 'area');
    if (feature?.geometry.type !== 'MultiPolygon') {
      throw new Error('pond geometry missing');
    }

    expect(feature.geometry.coordinates).toHaveLength(2);
    expect(feature.geometry.coordinates[0]?.[0]?.[0]).not.toEqual([37.7488622, 55.0559004]);
    expect(feature.properties).toMatchInlineSnapshot(`
      {
        "fill": "#217ea3",
        "fill-opacity": 0.06,
        "precision": "approximate",
        "stroke": "#217ea3",
        "stroke-dasharray": [
          5,
          3,
        ],
        "stroke-opacity": 0.85,
        "stroke-width": 2,
      }
    `);
    expect(JSON.stringify(geometry)).not.toContain('outline_expansion_meters');
    expect(pondSource).toContain('outline_expansion_meters');
  });

  it('preserves metadata, ID zero, ordinary text and normalized properties in the public collection', () => {
    const source = {
      type: 'FeatureCollection',
      metadata: { name: 'Map', description: '<p>hidden</p>', creator: 'Editor' },
      features: [
        {
          type: 'Feature',
          id: 0,
          properties: {
            description: '**raw**',
            iconCaption: '"Шелково Ривер" <b>Gate</b> &amp;',
            iconContent: '0',
            'marker-color': '#123456',
            stroke: '#abc',
            'stroke-width': '2',
            'stroke-opacity': '0.5',
            'stroke-dasharray': '5 3',
            fill: '#def',
            'fill-opacity': '0.1'
          },
          geometry: { type: 'Point', coordinates: [37, 55] }
        },
        {
          type: 'Feature',
          id: 1,
          properties: {},
          geometry: { type: 'Point', coordinates: [38, 56] }
        }
      ]
    };
    const editorial = parseEditorialGeometry(source, 'fixture');
    const geometry = buildPlaceMapPublicPayload([{ ...place, geometry: editorial }]).places[0]
      ?.geometry;
    const parsed = EditorialPublicGeometrySchema.parse(JSON.parse(JSON.stringify(geometry)));

    expect(editorial.features[0]?.iconCaption).toBe('"Шелково Ривер" <b>Gate</b> &amp;');
    expect(parsed.features[0]?.properties.iconCaption).toBe(editorial.features[0]?.iconCaption);

    expect(fromPublicEditorialGeometry(parsed).features.map(({ iconContent }) => iconContent))
      .toMatchInlineSnapshot(`
        [
          "0",
          undefined,
        ]
      `);

    expect(parsed.metadata).toMatchInlineSnapshot(`
      {
        "creator": "Editor",
        "description": "<p>hidden</p>",
        "name": "Map",
      }
    `);
    expect(parsed.features[0]).toMatchInlineSnapshot(`
      {
        "geometry": {
          "coordinates": [
            37,
            55,
          ],
          "type": "Point",
        },
        "id": 0,
        "properties": {
          "description": "**raw**",
          "fill": "#def",
          "fill-opacity": 0.1,
          "iconCaption": "\"Шелково Ривер\" <b>Gate</b> &amp;",
          "iconContent": "0",
          "marker-color": "#123456",
          "stroke": "#abc",
          "stroke-dasharray": [
            5,
            3,
          ],
          "stroke-opacity": 0.5,
          "stroke-width": 2,
        },
        "type": "Feature",
      }
    `);
  });

  it('rejects invalid prepared coordinates at the public adapter boundary', () => {
    const collection = parseEditorialGeometry(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 0,
            geometry: { type: 'Point', coordinates: [37, 55] },
            properties: {}
          }
        ]
      },
      'fixture'
    );
    const prepared = {
      ...collection,
      features: [
        {
          ...collection.features[0]!,
          geometry: { type: 'Point' as const, coordinates: [Infinity, 55] as const }
        }
      ]
    };
    expect(() => toPublicEditorialGeometry(prepared)).toThrow(/coordinates/u);
  });
});
