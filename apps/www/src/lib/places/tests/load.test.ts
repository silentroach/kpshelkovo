import { describe, expect, it } from 'vitest';

import { createEntityMentionGraph, createSiteMentionRegistry } from '@/lib/mentions';

import { buildPlacesDataset, buildPlacesGraphDataset } from '../load';
import { createPlaceMentionTarget } from '../mentions';
import { RawPlaceSchema, type RawPlace } from '../raw-schema';
import type { PlaceEntry, PlaceGeometry } from '../types';

const geometry: PlaceGeometry = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [37.74, 55.05] } }]
};

const rawPlace = (overrides?: Partial<RawPlace>): RawPlace => ({
  title: 'Буржуйка',
  name_cases: {
    gen: 'Буржуйки'
  },
  category: 'food',
  marker: 'foodtruck',
  status: 'existing',
  summary: 'Фудтрак в Шелково Форест',
  search_aliases: ['где поесть в Форесте'],
  location: {
    map_url: 'https://yandex.ru/navi/-/CTfgq-5r',
    address: 'Шелково Форест, Берёзовая улица, 21А',
    coordinates: { lat: 55.060526, lng: 37.716242 }
  },
  opening_hours: {
    description: 'С 10:00 до 22:00, вторник — выходной',
    periods: [
      {
        days: ['mon', 'wed', 'thu', 'fri', 'sat', 'sun'],
        opens_at: '10:00',
        closes_at: '22:00'
      }
    ]
  },
  contact: 'food/burzhuyka',
  ...overrides
});

const entry = (overrides?: Partial<PlaceEntry>): PlaceEntry => ({
  id: 'burzhuyka',
  body: 'Описание **места**.',
  data: rawPlace(),
  ...overrides
});

describe('buildPlacesDataset', () => {
  it('shares one build time and retains overlapping declarations in start and source order', () => {
    const buildMs = Date.parse('2026-12-08T11:00:00+03:00');
    const data = RawPlaceSchema.parse({
      ...rawPlace({ contact: undefined }),
      closures: [
        { started_at: '09.12.2026 10:00', ended_at: '09.12.2026 14:00' },
        { started_at: '08.12.2026', ended_at: '08.12.2026', source_url: '/news/closure/' },
        { started_at: '07.12.2026', ended_at: '07.12.2026' },
        { started_at: '08.12.2026 00:00', source_url: 'https://example.com/closure' }
      ]
    });
    const { bySlug } = buildPlacesDataset(
      [
        entry({ id: 'temporary', data }),
        entry({ id: 'manual', data: { ...data, availability: 'closed' } })
      ],
      { buildMs }
    );
    const temporary = bySlug.get('temporary')!;
    const manual = bySlug.get('manual')!;

    expect(temporary.closures).toMatchInlineSnapshot(`
      [
        {
          "end": 1796763600000,
          "endIso": "2026-12-08",
          "sourceUrl": "/news/closure/",
          "start": 1796677200000,
          "startIso": "2026-12-08",
        },
        {
          "end": undefined,
          "endIso": undefined,
          "sourceUrl": "https://example.com/closure",
          "start": 1796677200000,
          "startIso": "2026-12-08T00:00:00+03:00",
        },
        {
          "end": 1796814000000,
          "endIso": "2026-12-09T14:00:00+03:00",
          "sourceUrl": undefined,
          "start": 1796799600000,
          "startIso": "2026-12-09T10:00:00+03:00",
        },
      ]
    `);
    expect(
      [temporary, manual].map((place) => ({
        buildMs: place.closureSnapshot?.buildMs,
        availability: place.availability,
        manual: place.manualClosure,
        restoredHours: place.closureSnapshot?.runtimeOpeningHours,
        effectiveHours: place.openingHours
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "availability": "closed",
          "buildMs": 1796716800000,
          "effectiveHours": undefined,
          "manual": undefined,
          "restoredHours": undefined,
        },
        {
          "availability": "closed",
          "buildMs": 1796716800000,
          "effectiveHours": undefined,
          "manual": true,
          "restoredHours": undefined,
        },
      ]
    `);
  });

  it.each([
    ['2026-12-08T09:59:59+03:00', 'upcoming'],
    ['2026-12-08T10:00:00+03:00', 'active'],
    ['2026-12-08T13:59:59+03:00', 'active'],
    ['2026-12-08T14:00:00+03:00', 'ended']
  ])('applies precise Moscow boundaries at %s', (time, phase) => {
    const data = RawPlaceSchema.parse({
      ...rawPlace({ contact: undefined }),
      closures: [{ started_at: '08.12.2026 10:00', ended_at: '08.12.2026 14:00' }]
    });
    const place = buildPlacesDataset([entry({ data })], { buildMs: Date.parse(time) }).places[0]!;

    expect({
      closed: place.availability === 'closed',
      hasEffectiveHours: Boolean(place.openingHours),
      hasRestorationHours: Boolean(place.closureSnapshot?.runtimeOpeningHours),
      hasSnapshot: Boolean(place.closureSnapshot)
    }).toEqual({
      closed: phase === 'active',
      hasEffectiveHours: phase !== 'active',
      hasRestorationHours: phase === 'active',
      hasSnapshot: phase !== 'ended'
    });
  });

  it('keeps a date-only end through Moscow midnight and restores the same schedule', () => {
    const data = RawPlaceSchema.parse({
      ...rawPlace({ contact: undefined }),
      closures: [{ started_at: '08.12.2026 18:30', ended_at: '08.12.2026' }]
    });
    const midnight = Date.parse('2026-12-08T21:00:00Z');
    const closed = buildPlacesDataset([entry({ data })], { buildMs: midnight - 1 }).places[0]!;
    const reopened = buildPlacesDataset([entry({ data })], { buildMs: midnight }).places[0]!;
    const manuallyClosed = buildPlacesDataset(
      [entry({ data: { ...data, availability: 'closed' } })],
      { buildMs: midnight - 1 }
    ).places[0]!;

    expect(reopened.openingHours).toBeDefined();
    expect(closed.closureSnapshot?.runtimeOpeningHours).toEqual(reopened.openingHours);
    expect({
      availabilityBefore: closed.availability,
      endIso: closed.closures?.[0]?.endIso,
      availabilityAfter: reopened.availability,
      manualRestorationHours: manuallyClosed.closureSnapshot?.runtimeOpeningHours,
      snapshotAfter: reopened.closureSnapshot
    }).toMatchInlineSnapshot(`
      {
        "availabilityAfter": undefined,
        "availabilityBefore": "closed",
        "endIso": "2026-12-08",
        "manualRestorationHours": undefined,
        "snapshotAfter": undefined,
      }
    `);
  });

  it.each([
    ['09.12.2026 10:00', true],
    ['09.12.2026 10:01', false]
  ])('only retains hidden hours that can return within 24 hours (%s)', (end, expected) => {
    const data = RawPlaceSchema.parse({
      ...rawPlace({ contact: undefined }),
      closures: [{ started_at: '08.12.2026 10:00', ended_at: end }]
    });
    const place = buildPlacesDataset([entry({ data })], {
      buildMs: Date.parse('2026-12-08T10:00:00+03:00')
    }).places[0]!;

    expect(Boolean(place.closureSnapshot?.runtimeOpeningHours)).toBe(expected);
  });

  it('does not send hidden hours when adjacent periods keep the place closed beyond the window', () => {
    const data = RawPlaceSchema.parse({
      ...rawPlace({ contact: undefined }),
      closures: [
        { started_at: '08.12.2026 10:00', ended_at: '08.12.2026 14:00' },
        { started_at: '08.12.2026 14:00', ended_at: '09.12.2026 14:00' }
      ]
    });
    const place = buildPlacesDataset([entry({ data })], {
      buildMs: Date.parse('2026-12-08T10:00:00+03:00')
    }).places[0]!;

    expect(place.closureSnapshot?.runtimeOpeningHours).toBeUndefined();
  });

  it.each(['existing', 'planned', 'underConstruction'] as const)(
    'withholds hours during closure without losing the source or %s lifecycle',
    (status) => {
      const data = RawPlaceSchema.parse(
        rawPlace({ contact: undefined, status, availability: 'closed' })
      );
      const sourceHours = structuredClone(data.opening_hours);
      const closed = buildPlacesDataset([entry({ data })]).places[0]!;
      const reopened = buildPlacesDataset([entry({ data: { ...data, availability: undefined } })])
        .places[0]!;

      expect(closed.status).toBe(status);
      expect({
        availability: closed.availability,
        effectiveHours: closed.openingHours,
        sourcePreserved: JSON.stringify(data.opening_hours) === JSON.stringify(sourceHours),
        restored: reopened.openingHours?.periods.length
      }).toMatchInlineSnapshot(`
        {
          "availability": "closed",
          "effectiveHours": undefined,
          "restored": 1,
          "sourcePreserved": true,
        }
      `);
    }
  );

  it.each([undefined, 'Вход со двора.'])(
    'maps periods with optional explanation %s',
    (description) => {
      const data = RawPlaceSchema.parse(
        rawPlace({
          contact: undefined,
          opening_hours: {
            description,
            periods: [{ days: ['mon'], opens_at: '09:00', closes_at: '13:00' }]
          }
        })
      );
      const loaded = buildPlacesDataset([entry({ data })]).places[0]?.openingHours;
      expect(loaded?.description).toBe(description);
      expect(loaded?.periods).toMatchInlineSnapshot(`
      [
        {
          "closesAt": "13:00",
          "days": [
            "mon",
          ],
          "opensAt": "09:00",
        },
      ]
    `);
    }
  );

  it('RawPlaceSchema reports the place title and day for conflicting hours', () => {
    expect(() =>
      RawPlaceSchema.parse(
        rawPlace({
          contact: undefined,
          opening_hours: {
            periods: [
              { days: ['wed'], opens_at: '09:00', closes_at: '13:00' },
              { days: ['wed'], opens_at: '12:00', closes_at: '18:00' }
            ]
          }
        })
      )
    ).toThrow(
      /place .*Буржуйка.*: opening-hours periods conflict on wed: 09:00–13:00 and 12:00–18:00/
    );
  });

  it('keeps different slugs with identical coordinates, regardless of map visibility', () => {
    const data = buildPlacesDataset([
      entry({ id: 'restaurant', data: rawPlace({ contact: undefined, show_on_map: true }) }),
      entry({ id: 'checkpoint', data: rawPlace({ contact: undefined }) })
    ]);
    expect(data.places.map(({ slug, showOnMap }) => ({ slug, showOnMap }))).toMatchInlineSnapshot(`
      [
        {
          "showOnMap": false,
          "slug": "checkpoint",
        },
        {
          "showOnMap": true,
          "slug": "restaurant",
        },
      ]
    `);
    expect(data.bySlug.get('checkpoint')?.coordinates).toEqual(
      data.bySlug.get('restaurant')?.coordinates
    );
  });
  it('maps a Markdown entry and resolves its optional contact', () => {
    const data = buildPlacesDataset([entry()], {
      contactUrls: new Map([['food/burzhuyka', '/sarafan/food/burzhuyka/']])
    });
    const place = data.places[0];

    expect(place).toMatchInlineSnapshot(`
      {
        "address": "Шелково Форест, Берёзовая улица, 21А",
        "availability": undefined,
        "body": "Описание **места**.",
        "canonical": "https://kpshelkovo.online/map/burzhuyka/",
        "category": "food",
        "closureSnapshot": undefined,
        "closures": undefined,
        "contact": {
          "id": "food/burzhuyka",
          "url": "/sarafan/food/burzhuyka/",
        },
        "coordinates": {
          "lat": 55.060526,
          "lng": 37.716242,
        },
        "geometry": undefined,
        "manualClosure": undefined,
        "mapLayer": undefined,
        "mapPreview": undefined,
        "mapUrl": "https://yandex.ru/navi/-/CTfgq-5r",
        "markdownUrl": "/map/burzhuyka/index.md",
        "marker": "foodtruck",
        "mentions": [],
        "name": "Буржуйка",
        "nameCases": {
          "gen": "Буржуйки",
        },
        "openingHours": {
          "description": "С 10:00 до 22:00, вторник — выходной",
          "periods": [
            {
              "closesAt": "22:00",
              "days": [
                "mon",
                "wed",
                "thu",
                "fri",
                "sat",
                "sun",
              ],
              "opensAt": "10:00",
            },
          ],
        },
        "searchAliases": [
          "где поесть в Форесте",
        ],
        "showGeometryByDefault": undefined,
        "showOnMap": false,
        "slug": "burzhuyka",
        "status": "existing",
        "summary": "Фудтрак в Шелково Форест",
        "url": "/map/burzhuyka/",
      }
    `);
    expect(data.bySlug.get('burzhuyka')).toBe(place);
  });

  it('rejects a missing linked contact', () => {
    expect(() => buildPlacesDataset([entry()])).toThrowErrorMatchingInlineSnapshot(
      `[Error: place "burzhuyka" references missing contact "food/burzhuyka"]`
    );
  });

  it('joins optional geometry by the canonical place slug', () => {
    const data = buildPlacesDataset([entry()], {
      contactUrls: new Map([['food/burzhuyka', '/sarafan/food/burzhuyka/']]),
      geometries: new Map([['burzhuyka', geometry]])
    });

    expect(data.places[0]?.geometry).toBe(geometry);
    expect(data.places[0]?.coordinates).toEqual({ lat: 55.060526, lng: 37.716242 });
    expect(data.places[0]?.showOnMap).toBe(false);
  });

  it('rejects geometry without a matching Markdown place', () => {
    expect(() =>
      buildPlacesDataset([entry()], {
        geometries: new Map([['orphan', geometry]])
      })
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: place geometry "orphan.geojson" has no matching Markdown place]`
    );
  });

  it('loads a standalone place with a generated map URL', () => {
    const coordinates = { lat: 55.06070312345, lng: 37.74689498765 };
    const data = buildPlacesDataset([
      entry({
        data: rawPlace({
          contact: undefined,
          location: {
            coordinates
          },
          opening_hours: undefined
        })
      })
    ]);

    expect({
      address: data.places[0]?.address,
      contact: data.places[0]?.contact,
      mapUrl: data.places[0]?.mapUrl,
      openingHours: data.places[0]?.openingHours
    }).toMatchInlineSnapshot(`
      {
        "address": undefined,
        "contact": undefined,
        "mapUrl": "https://yandex.ru/maps/?pt=37.74689499,55.06070312&z=18&l=map",
        "openingHours": undefined,
      }
    `);
    expect(data.places[0]?.coordinates).toBe(coordinates);
    expect(coordinates).toMatchInlineSnapshot(`
      {
        "lat": 55.06070312345,
        "lng": 37.74689498765,
      }
    `);
  });

  it('keeps an explicitly supplied map_url even when its point has more digits', () => {
    const coordinates = { lat: 55.06070312345, lng: 37.74689498765 };
    const mapUrl = 'https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor';
    const place = buildPlacesDataset([
      entry({
        data: rawPlace({
          contact: undefined,
          location: { coordinates, map_url: mapUrl }
        })
      })
    ]).places[0];

    expect({ mapUrl: place?.mapUrl, source: place?.coordinates }).toMatchInlineSnapshot(`
      {
        "mapUrl": "https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor",
        "source": {
          "lat": 55.06070312345,
          "lng": 37.74689498765,
        },
      }
    `);
  });

  it('resolves another place in a place body', () => {
    const mentionRegistry = createSiteMentionRegistry([
      createPlaceMentionTarget('burzhuyka', 'Буржуйка'),
      createPlaceMentionTarget('apple-garden', 'Яблоневый сад', {
        gen: 'Яблоневого сада'
      })
    ]);
    const data = buildPlacesDataset([entry({ body: 'Можно дойти от @apple-garden:gen.' })], {
      contactUrls: new Map([['food/burzhuyka', '/sarafan/food/burzhuyka/']]),
      mentionRegistry
    });

    expect(data.places[0]?.body).toBe('Можно дойти от [Яблоневого сада](/map/apple-garden/).');
  });

  it('projects site graph refs targeting a place onto the detail dataset', () => {
    const places = buildPlacesDataset([entry()], {
      contactUrls: new Map([['food/burzhuyka', '/sarafan/food/burzhuyka/']])
    });
    const graph = createEntityMentionGraph([
      {
        target: { type: 'place', slug: 'burzhuyka' },
        source: { section: 'news', kind: 'article', id: '2026/07/food-truck' },
        title: 'В Шелково открылся фудтрак',
        htmlUrl: '/news/2026/07/food-truck/',
        markdownUrl: '/news/2026/07/food-truck/index.md'
      }
    ]);
    const enriched = buildPlacesGraphDataset(places, graph);

    expect(enriched.bySlug.get('burzhuyka')).toBe(enriched.places[0]);
    expect(enriched.places[0]?.backlinks.news).toMatchInlineSnapshot(`
      [
        {
          "excerpt": undefined,
          "htmlUrl": "/news/2026/07/food-truck/",
          "kind": "article",
          "markdownUrl": "/news/2026/07/food-truck/index.md",
          "mentionedAt": undefined,
          "section": "news",
          "sortKey": undefined,
          "sourceId": "2026/07/food-truck",
          "title": "В Шелково открылся фудтрак",
        },
      ]
    `);
  });

  it('rejects a place that mentions itself', () => {
    const mentionRegistry = createSiteMentionRegistry([
      createPlaceMentionTarget('burzhuyka', 'Буржуйка')
    ]);

    expect(() =>
      buildPlacesDataset([entry({ body: 'Описание @burzhuyka.' })], {
        contactUrls: new Map([['food/burzhuyka', '/sarafan/food/burzhuyka/']]),
        mentionRegistry
      })
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: place "burzhuyka" body contains self entity mention "place:burzhuyka"]`
    );
  });
});
