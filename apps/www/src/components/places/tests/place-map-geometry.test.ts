import { expect, it } from 'vitest';

import type { PlaceMapItem } from '@/lib/places/map-types';

import {
  createMapFeatures,
  fromPublicEditorialGeometry,
  getInitialPlaceLocation,
  getMarkerScale,
  getPaddedBounds,
  getPlaceBounds,
  getSelectionSetBounds
} from '../place-map-geometry';

const place = (slug: string, lng: number, lat: number): PlaceMapItem => ({
  slug,
  name: slug,
  status: 'existing',
  coordinates: { lng, lat },
  url: `/map/${slug}/`
});

it('frames set geometry together with its main marker, not just its label point', () => {
  const member: PlaceMapItem = {
    ...place('member', 37, 55),
    geometry: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [36, 55] } },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [37, 54],
              [37, 56]
            ]
          }
        },
        {
          type: 'Feature',
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [38, 55],
                  [38, 56],
                  [37, 55],
                  [38, 55]
                ]
              ]
            ]
          }
        }
      ]
    }
  };
  expect(getSelectionSetBounds([], [member])).toMatchInlineSnapshot(`
    [
      [
        35.4,
        53.4,
      ],
      [
        38.6,
        56.6,
      ],
    ]
  `);
  expect(getSelectionSetBounds([], [])).toBeUndefined();
});

it('frames canonical places independently of editorial geometry', () => {
  const remote = place('remote', 2.35, 48.85);
  const local = place('local', 37.72, 55.06);
  expect(getPlaceBounds([remote])).toMatchInlineSnapshot(`
    [
      [
        2.349,
        48.849,
      ],
      [
        2.351,
        48.851,
      ],
    ]
  `);
  expect(getPlaceBounds([remote, local])).toMatchInlineSnapshot(`
    [
      [
        -8.261,
        46.987,
      ],
      [
        48.331,
        56.923,
      ],
    ]
  `);
  expect(getPlaceBounds([])).toMatchInlineSnapshot(`
    [
      [
        37.708,
        55.049,
      ],
      [
        37.764,
        55.081,
      ],
    ]
  `);
  expect(createMapFeatures([remote, local]).map(({ id, geometry }) => ({ id, geometry })))
    .toMatchInlineSnapshot(`
      [
        {
          "geometry": {
            "coordinates": [
              2.35,
              48.85,
            ],
            "type": "Point",
          },
          "id": "remote",
        },
        {
          "geometry": {
            "coordinates": [
              37.72,
              55.06,
            ],
            "type": "Point",
          },
          "id": "local",
        },
      ]
    `);
});

it('starts at a fixed zoom around the center of the visible places', () => {
  expect(
    getInitialPlaceLocation([
      [36, 54],
      [38, 56]
    ])
  ).toMatchInlineSnapshot(`
    {
      "center": [
        37,
        55,
      ],
      "duration": 0,
      "zoom": 15.25,
    }
  `);
});

it('keeps existing padded cluster extent and marker scale', () => {
  expect(
    getPaddedBounds([
      [37.716242, 55.060526],
      [37.746894, 55.060703]
    ])
  ).toMatchInlineSnapshot(`
      [
        [
          37.707046,
          55.060473,
        ],
        [
          37.75609,
          55.060756,
        ],
      ]
    `);
  expect([13.5, 15, 16, 17, 18, 19].map((zoom) => getMarkerScale(zoom).toFixed(3)))
    .toMatchInlineSnapshot(`
      [
        "0.625",
        "0.850",
        "1.000",
        "1.150",
        "1.300",
        "1.300",
      ]
    `);
});

it('maps prepared public properties without changing coordinates or applying another expansion', () => {
  const ring: [number, number][] = [
    [37.74, 55.05],
    [37.75, 55.05],
    [37.74, 55.05]
  ];
  const result = fromPublicEditorialGeometry({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 0,
        geometry: { type: 'Polygon', coordinates: [ring] },
        properties: {
          stroke: '#123456',
          'stroke-width': 2.5,
          'stroke-opacity': 0.6,
          'stroke-dasharray': [6, 3],
          fill: '#abcdef',
          'fill-opacity': 0.2,
          description: '<b>hidden</b>',
          precision: 'approximate'
        }
      }
    ]
  });
  expect(result.features[0]).toMatchObject({
    id: 0,
    geometry: { type: 'Polygon', coordinates: [ring] },
    stroke: '#123456',
    strokeWidth: 2.5,
    strokeOpacity: 0.6,
    strokeDasharray: [6, 3],
    fill: '#abcdef',
    fillOpacity: 0.2,
    description: '<b>hidden</b>',
    precision: 'approximate'
  });
});
