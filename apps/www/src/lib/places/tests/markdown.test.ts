import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import type { PlaceOpeningHours, PlaceWithBacklinks } from '../types';

let buildPlaceMarkdown: typeof import('../markdown').buildPlaceMarkdown;
let buildPlacesMarkdown: typeof import('../markdown').buildPlacesMarkdown;
let selectPlaceRelatedMaterials: typeof import('../related').selectPlaceRelatedMaterials;
let statusBacklink: typeof import('./related.test-helper').statusBacklink;
let testRelatedStatus: typeof import('./related.test-helper').testRelatedStatus;

const frontmatterSchema = z.strictObject({
  title: z.string().min(1),
  category: z
    .enum([
      'entrance',
      'children',
      'sport',
      'walking',
      'food',
      'services',
      'nature',
      'water',
      'infrastructure'
    ])
    .optional(),
  status: z.enum(['existing', 'planned', 'underConstruction']),
  availability: z.literal('closed').optional(),
  closures: z
    .array(
      z.strictObject({
        start: z.string(),
        end: z.string().optional(),
        url: z.url().optional()
      })
    )
    .optional(),
  address: z.string().min(1).optional(),
  map: z.strictObject({
    url: z.url(),
    coordinates: z.strictObject({ lat: z.number(), lng: z.number() })
  }),
  html_url: z.url(),
  contact_url: z.url().optional(),
  index_url: z.url(),
  opening_hours: z
    .strictObject({
      timezone: z.literal('Europe/Moscow'),
      description: z.string().min(1).optional(),
      periods: z
        .array(
          z.strictObject({
            days: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).min(1),
            opens_at: z.string().regex(/^\d{2}:\d{2}$/u),
            closes_at: z.string().regex(/^\d{2}:\d{2}$/u)
          })
        )
        .min(1)
    })
    .optional()
});

const readCard = (value: PlaceWithBacklinks) => {
  const markdown = buildPlaceMarkdown(value);
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(markdown);
  if (!match) {
    throw new Error('Expected leading YAML frontmatter');
  }
  return { frontmatter: frontmatterSchema.parse(parse(match[1]!)), body: match[2]! };
};

const place: PlaceWithBacklinks = {
  showOnMap: true,
  slug: 'burzhuyka',
  name: 'Буржуйка',
  category: 'food',
  status: 'existing',
  summary: 'Фудтрак в Шелково Форест',
  body: 'Описание **места**.',
  mentions: [],
  backlinks: {
    events: [],
    news: [
      {
        section: 'news',
        kind: 'article',
        sourceId: '2026/07/food-truck',
        title: 'В Шелково открылся фудтрак',
        htmlUrl: '/news/2026/07/food-truck/',
        markdownUrl: '/news/2026/07/food-truck/index.md',
        excerpt: 'Фудтрак работает каждый день.',
        mentionedAt: '2026-07-23T09:00:00.000+03:00'
      }
    ],
    status: [],
    reviews: [],
    places: [],
    people: [],
    contacts: [],
    kb: []
  },
  address: 'Шелково Форест, Берёзовая улица, 21А',
  coordinates: { lat: 55.060526, lng: 37.716242 },
  mapUrl: 'https://yandex.ru/navi/-/CTfgq-5r',
  openingHours: {
    description: 'С 10:00 до 22:00, вторник — выходной',
    periods: [
      {
        days: ['mon', 'wed', 'thu', 'fri', 'sat', 'sun'],
        opensAt: '10:00',
        closesAt: '22:00'
      }
    ]
  },
  contact: {
    id: 'food/burzhuyka',
    url: '/sarafan/food/burzhuyka/'
  },
  url: '/map/burzhuyka/',
  markdownUrl: '/map/burzhuyka/index.md',
  canonical: 'https://kpshelkovo.online/map/burzhuyka/'
};

beforeAll(async () => {
  // status/view captures the current year at import time.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-01T09:00:00Z') });
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ buildPlaceMarkdown, buildPlacesMarkdown } = await import('../markdown'));
  ({ selectPlaceRelatedMaterials } = await import('../related'));
  ({ statusBacklink, testRelatedStatus } = await import('./related.test-helper'));
});
afterAll(() => vi.useRealTimers());

describe('places Markdown', () => {
  it('exports editorial closure without effective hours', () => {
    const { frontmatter } = readCard({
      ...place,
      availability: 'closed',
      openingHours: undefined
    });
    expect({
      availability: frontmatter.availability,
      status: frontmatter.status,
      hours: frontmatter.opening_hours
    }).toMatchInlineSnapshot(`
      {
        "availability": "closed",
        "hours": undefined,
        "status": "existing",
      }
    `);
    expect(readCard(place).frontmatter).not.toHaveProperty('availability');
  });

  it('exports closure dates and sources without inventing time or a reopening date', () => {
    const { frontmatter } = readCard({
      ...place,
      closures: [
        {
          start: Date.parse('2026-11-15T00:00:00+03:00'),
          startIso: '2026-11-15',
          sourceUrl: '/news/2026/11/checkpoint-closures/'
        },
        {
          start: Date.parse('2026-12-08T10:00:00+03:00'),
          end: Date.parse('2026-12-08T14:00:00+03:00'),
          startIso: '2026-12-08T10:00:00+03:00',
          endIso: '2026-12-08T14:00:00+03:00'
        }
      ]
    });
    expect(frontmatter.closures).toMatchInlineSnapshot(`
      [
        {
          "start": "2026-11-15",
          "url": "https://example.com/news/2026/11/checkpoint-closures/",
        },
        {
          "end": "2026-12-08T14:00:00+03:00",
          "start": "2026-12-08T10:00:00+03:00",
        },
      ]
    `);
    expect(readCard(place).frontmatter).not.toHaveProperty('closures');
  });
  it('keeps the complete graph and context independently of the compact HTML selection', () => {
    const incidents = [
      testRelatedStatus('short-a', { ended_at: '05.11.2026 11:00' }),
      testRelatedStatus('short-b', { kind: 'incident', started_at: '05.11.2026 10:30' }),
      testRelatedStatus('detailed', {}, 'Описание с @club.')
    ];
    const status = { byId: new Map(incidents.map((incident) => [incident.id, incident])) };
    const refs = Array.from({ length: 5 }, (_, index) => ({
      section: 'kb' as const,
      kind: 'guide' as const,
      sourceId: `/kb/guide-${index}/`,
      title: `Справка ${index}`,
      htmlUrl: `/kb/guide-${index}/`,
      markdownUrl: `/kb/guide-${index}/index.md`,
      excerpt: `Контекст ${index}`
    }));
    const card: PlaceWithBacklinks = {
      ...place,
      slug: 'club',
      backlinks: {
        ...place.backlinks,
        kb: refs,
        status: incidents.map(statusBacklink),
        news: Array.from({ length: 5 }, (_, index) => ({
          ...place.backlinks.news[0]!,
          sourceId: `news-${index}`,
          markdownUrl: `/news/item-${index}/index.md`
        })),
        events: [
          {
            section: 'events',
            kind: 'event',
            sourceId: 'event',
            title: 'Встреча',
            htmlUrl: '/events/event/',
            markdownUrl: '/events/event/index.md'
          }
        ],
        reviews: [
          {
            section: 'reviews',
            kind: 'review',
            sourceId: 'review',
            title: 'Отзыв',
            htmlUrl: '/reviews/review/',
            markdownUrl: '/reviews/review/index.md'
          }
        ],
        people: [
          {
            section: 'people',
            kind: 'person',
            sourceId: 'person',
            title: 'Человек',
            htmlUrl: '/people/person/',
            markdownUrl: '/people/person/index.md'
          }
        ],
        places: [
          {
            section: 'places',
            kind: 'place',
            sourceId: 'place',
            title: 'Сосед',
            htmlUrl: '/map/place/',
            markdownUrl: '/map/place/index.md'
          }
        ],
        contacts: [
          {
            section: 'contacts',
            kind: 'contact',
            sourceId: 'contact',
            title: 'Контакт',
            htmlUrl: '/sarafan/contact/',
            markdownUrl: '/sarafan/contact/index.md'
          }
        ]
      }
    };
    const before = buildPlaceMarkdown(card, status);
    selectPlaceRelatedMaterials(card, status, () => 0.5);
    const markdown = buildPlaceMarkdown(card, status);
    expect(markdown).toBe(before);
    for (const ref of Object.values(card.backlinks).flat()) {
      expect(markdown).toContain(`](https://example.com${ref.markdownUrl})`);
      if (ref.excerpt) {
        expect(markdown).toContain(ref.excerpt);
      }
    }
    expect({
      sharedCalendarLinks: markdown.match(
        /\]\(https:\/\/example.com\/status\/calendar\/2026\/11\/index.md\)/gu
      )?.length,
      detailCompanion: markdown.includes('/status/incidents/2026/11/detailed/index.md'),
      noCalendarFragment: !markdown.includes('index.md#2026-11-05'),
      period: markdown.includes('5 ноября, 10:00'),
      maintenanceCompletionNote:
        markdown.includes('Заявленный период') || markdown.includes('; Завершено'),
      maintenanceKind: markdown.includes('Плановые работы; 5 ноября'),
      authorBody: markdown.includes('Описание **места**.'),
      frontmatter: markdown.startsWith('---\n')
    }).toMatchInlineSnapshot(`
      {
        "authorBody": true,
        "detailCompanion": true,
        "frontmatter": true,
        "maintenanceCompletionNote": false,
        "maintenanceKind": true,
        "noCalendarFragment": true,
        "period": true,
        "sharedCalendarLinks": 2,
      }
    `);
  });

  it('publishes the rounded point but leaves the editorial map URL unchanged', () => {
    const coordinates = { lat: 55.06070312345, lng: 37.74689498765 };
    const mapUrl = 'https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor';
    const { frontmatter } = readCard({ ...place, coordinates, mapUrl });

    expect({
      coordinates: frontmatter.map.coordinates,
      mapUrl: frontmatter.map.url,
      source: coordinates
    }).toMatchInlineSnapshot(`
        {
          "coordinates": {
            "lat": 55.06070312,
            "lng": 37.74689499,
          },
          "mapUrl": "https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor",
          "source": {
            "lat": 55.06070312345,
            "lng": 37.74689498765,
          },
        }
      `);
  });

  it('publishes only public metadata with precise coordinates and absolute URLs', () => {
    const { frontmatter, body } = readCard({
      ...place,
      marker: 'foodtruck',
      nameCases: { gen: 'Буржуйки' },
      searchAliases: ['фудтрак'],
      geometry: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            precision: 'approximate',
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [37.71, 55.06],
                  [37.72, 55.06],
                  [37.71, 55.07],
                  [37.71, 55.06]
                ]
              ]
            }
          }
        ]
      }
    });
    expect(frontmatter).toMatchInlineSnapshot(`
      {
        "address": "Шелково Форест, Берёзовая улица, 21А",
        "category": "food",
        "contact_url": "https://example.com/sarafan/food/burzhuyka/",
        "html_url": "https://kpshelkovo.online/map/burzhuyka/",
        "index_url": "https://example.com/map/index.md",
        "map": {
          "coordinates": {
            "lat": 55.060526,
            "lng": 37.716242,
          },
          "url": "https://yandex.ru/navi/-/CTfgq-5r",
        },
        "opening_hours": {
          "description": "С 10:00 до 22:00, вторник — выходной",
          "periods": [
            {
              "closes_at": "22:00",
              "days": [
                "mon",
                "wed",
                "thu",
                "fri",
                "sat",
                "sun",
              ],
              "opens_at": "10:00",
            },
          ],
          "timezone": "Europe/Moscow",
        },
        "status": "existing",
        "title": "Буржуйка",
      }
    `);
    expect(body).not.toMatch(
      /## (?:Сведения|Время работы|Ссылки)|Категория:|Статус:|Адрес:|Координаты:/u
    );
    expect(body).not.toContain(place.openingHours!.description);
    expect(body).not.toMatch(/yandex\.ru|\/sarafan\/|\/map\/index\.md/u);
  });

  it.each(['existing', 'planned', 'underConstruction'] as const)(
    'omits missing optional keys and preserves lifecycle code %s',
    (status) => {
      const { frontmatter, body } = readCard({
        ...place,
        category: undefined,
        address: undefined,
        contact: undefined,
        openingHours: undefined,
        status
      });
      expect(frontmatter.status).toBe(status);
      expect(Object.keys(frontmatter).sort()).toMatchInlineSnapshot(`
        [
          "html_url",
          "index_url",
          "map",
          "status",
          "title",
        ]
      `);
      expect(body).not.toMatch(
        /Время работы|Часы работы|выходной|Открыто сейчас|Сейчас закрыто|неизвестно|расписание/iu
      );
    }
  );

  it.each([undefined, 'Вход со двора.'])(
    'preserves unsorted intervals, breaks and days off with optional note: %s',
    (description) => {
      const openingHours: PlaceOpeningHours = {
        description,
        periods: [
          { days: ['mon', 'tue', 'wed', 'thu', 'fri'], opensAt: '14:00', closesAt: '18:00' },
          { days: ['mon', 'tue', 'wed', 'thu', 'fri'], opensAt: '09:00', closesAt: '13:00' }
        ]
      };
      const { frontmatter, body } = readCard({ ...place, showOnMap: false, openingHours });
      expect(frontmatter.opening_hours?.periods).toMatchInlineSnapshot(`
        [
          {
            "closes_at": "18:00",
            "days": [
              "mon",
              "tue",
              "wed",
              "thu",
              "fri",
            ],
            "opens_at": "14:00",
          },
          {
            "closes_at": "13:00",
            "days": [
              "mon",
              "tue",
              "wed",
              "thu",
              "fri",
            ],
            "opens_at": "09:00",
          },
        ]
      `);
      expect(frontmatter.opening_hours?.description).toBe(description);
      expect(Object.keys(frontmatter.opening_hours!).sort()).toEqual(
        description ? ['description', 'periods', 'timezone'] : ['periods', 'timezone']
      );
      expect(body).not.toMatch(
        /Время работы|14:00|09:00|выходной|Вход со двора|Сейчас закрыто|Открыто сейчас/u
      );
    }
  );

  it.each([
    {
      name: 'daily hours',
      periods: [
        {
          days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
          opensAt: '07:00',
          closesAt: '23:00'
        }
      ]
    },
    {
      name: 'matching hours on non-adjacent days with longer Friday and Saturday hours',
      periods: [
        { days: ['mon', 'tue', 'wed', 'thu', 'sun'], opensAt: '09:00', closesAt: '22:00' },
        { days: ['fri', 'sat'], opensAt: '09:00', closesAt: '23:00' }
      ]
    }
  ] as const)('roundtrips $name without printed grouping', ({ periods }) => {
    const { frontmatter, body } = readCard({ ...place, openingHours: { periods } });
    expect(
      frontmatter.opening_hours?.periods.map((period) => ({
        days: period.days,
        opensAt: period.opens_at,
        closesAt: period.closes_at
      }))
    ).toEqual(periods);
    expect(frontmatter.opening_hours).not.toHaveProperty('description');
    expect(body).not.toMatch(/Время работы|Ежедневно|07:00|09:00|22:00|23:00/u);
  });

  it('keeps index links and visibility unchanged', () => {
    const markdown = buildPlacesMarkdown([
      place,
      { ...place, slug: 'hidden', showOnMap: false, markdownUrl: '/map/hidden/index.md' }
    ]);
    expect(markdown).toContain('https://example.com/map/');
    expect(markdown).toContain('https://example.com/map/data/places.json');
    expect(markdown).not.toContain('/map/data/parcels');
    expect(markdown).toContain('https://example.com/map/burzhuyka/index.md');
    expect(markdown).not.toMatch(/^---|\/map\/hidden\/|apps\/www|src\/|repo:/u);
  });

  it('preserves hidden-card metadata, editorial body and grouped backlink context', () => {
    const { frontmatter, body } = readCard({
      ...place,
      showOnMap: false,
      mapUrl: 'https://yandex.ru/maps/?pt=37.716242,55.060526&z=17&l=map',
      body: 'Описание **места**. Рядом [Пляж](/map/beach/).',
      backlinks: {
        ...place.backlinks,
        places: [
          {
            section: 'places',
            kind: 'place',
            sourceId: 'beach',
            title: 'Пляж',
            htmlUrl: '/map/beach/',
            markdownUrl: '/map/beach/index.md',
            excerpt: 'Рядом с фудтраком.'
          }
        ]
      }
    });
    expect({ html: frontmatter.html_url, map: frontmatter.map.url, index: frontmatter.index_url })
      .toMatchInlineSnapshot(`
      {
        "html": "https://kpshelkovo.online/map/burzhuyka/",
        "index": "https://example.com/map/index.md",
        "map": "https://yandex.ru/maps/?pt=37.716242,55.060526&z=17&l=map",
      }
    `);
    expect(body).toContain(
      '# Буржуйка\n\nФудтрак в Шелково Форест\n\nОписание **места**. Рядом [Пляж](/map/beach/).'
    );
    expect(body).toContain('## Где упоминается\n\n### Новости');
    expect(body).toContain(
      '[В Шелково открылся фудтрак](https://example.com/news/2026/07/food-truck/index.md) — Новость; 23 июля'
    );
    expect(body).toContain('Фудтрак работает каждый день.');
    expect(body).toContain('### Карта\n\n- [Пляж](https://example.com/map/beach/index.md) — Место');
    expect(body).toContain('Рядом с фудтраком.');
    expect(body).not.toMatch(/\?h=|apps\/www|src\/|repo:/u);
  });

  it('retains author headings and links even when they resemble generated metadata', () => {
    const { body } = readCard({
      ...place,
      body: `## Сведения\n\nАвторское **описание**.\n\n## Время работы\n\nУточняйте перед поездкой.\n\n## Ссылки\n\n[Карта](${place.mapUrl})`
    });
    expect(body.match(/^## Сведения$/gmu)).toHaveLength(1);
    expect(body).toContain('Авторское **описание**.');
    expect(body).toContain('## Время работы\n\nУточняйте перед поездкой.');
    expect(body).toContain(`## Ссылки\n\n[Карта](${place.mapUrl})`);
    expect(body).not.toContain('Координаты:');
  });

  it('keeps the title, summary and explicit empty state without editorial body', () => {
    const { body } = readCard({
      ...place,
      body: '',
      backlinks: {
        events: [],
        news: [],
        status: [],
        reviews: [],
        places: [],
        people: [],
        contacts: [],
        kb: []
      }
    });

    expect(body.trim()).toMatchInlineSnapshot(`
      "# Буржуйка

      Фудтрак в Шелково Форест

      ## Где упоминается

      - Пока публичных упоминаний не найдено."
    `);
  });
});
