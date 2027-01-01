/// <reference types="astro/client" />

import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { PLACE_MARKER_IMAGES } from '@/components/places/marker-images';
import { definePlaceAvailabilityElement } from '@/components/places/place-availability';
// @ts-expect-error Astro modules are resolved by Astro/Vitest at test time.
import PlacePreview from '@/components/places/PlacePreview.astro';
import { buildPlaceMapPublicPayload } from '@/lib/places/map-public';
import { toPlaceMarkdownPublic } from '@/lib/places/markdown-public';
import type { PlaceMarker } from '@/lib/places/schema';
import type {
  PlaceBacklinks,
  PlaceClosure,
  PlaceClosureSnapshot,
  PlaceContact,
  PlaceOpeningHours
} from '@/lib/places/types';
import type { StatusIncident } from '@/lib/status/types';
import { readSchemaGraph } from '@/lib/tests/schema-graph';
import { createAstroContainer } from '@/test/astro-container';

import { testPlace } from './place.test-helper';
import { testRelatedPlace, testRelatedStatus } from './related.test-helper';

const fixture = vi.hoisted(() => ({
  place: {
    showOnMap: true,
    slug: 'apple-garden',
    name: 'Яблоневый сад',
    category: 'nature' as const,
    status: 'existing' as const,
    availability: undefined as 'closed' | undefined,
    manualClosure: undefined as true | undefined,
    closures: undefined as readonly PlaceClosure[] | undefined,
    closureSnapshot: undefined as PlaceClosureSnapshot | undefined,
    summary: 'Сад рядом со спортивной площадкой',
    body: 'Подробное описание места.',
    mentions: [],
    address: 'Адрес места' as string | undefined,
    contact: undefined as PlaceContact | undefined,
    openingHours: undefined as PlaceOpeningHours | undefined,
    coordinates: { lat: 55.06371, lng: 37.724333 },
    mapUrl: 'https://yandex.ru/maps/?pt=37.724333,55.06371',
    url: '/map/apple-garden/',
    markdownUrl: '/map/apple-garden/index.md',
    canonical: 'https://example.com/map/apple-garden/',
    backlinks: {
      events: [],
      kb: [],
      news: [
        {
          section: 'news' as const,
          kind: 'article' as const,
          sourceId: '2026/05/apple-garden',
          title: 'В Шелково появился Яблоневый сад',
          htmlUrl: '/news/2026/05/apple-garden/',
          markdownUrl: '/news/2026/05/apple-garden/index.md',
          excerpt: 'Жители высадили первые яблони.',
          mentionedAt: '2026-05-03T09:00:00.000+03:00'
        }
      ],
      status: [],
      reviews: [],
      places: [],
      people: [],
      contacts: []
    } as PlaceBacklinks
  },
  incidents: [] as StatusIncident[],
  neighbors: [] as {
    readonly slug: string;
    readonly status: 'planned' | 'underConstruction';
    readonly marker?: PlaceMarker;
  }[]
}));

vi.mock('@/lib/places/load', () => ({
  loadPlaces: async () => [
    fixture.place,
    ...fixture.neighbors.map((neighbor) => ({
      ...fixture.place,
      showOnMap: true,
      slug: neighbor.slug,
      name: neighbor.slug,
      status: neighbor.status,
      marker: neighbor.marker,
      url: `/map/${neighbor.slug}/`
    }))
  ],
  loadPlaceWithBacklinks: async () => fixture.place
}));

vi.mock('@/lib/status/load', () => ({
  loadStatusData: async () => ({
    incidents: fixture.incidents,
    byId: new Map(fixture.incidents.map((incident) => [incident.id, incident]))
  })
}));

// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import PlacePage from '@/pages/map/[slug]/index.astro';

const renderPageHtml = async () => {
  const container = await createAstroContainer();
  return container.renderToString(PlacePage, {
    params: { slug: fixture.place.slug },
    request: new Request(fixture.place.canonical)
  });
};

const renderPage = async () => {
  const window = new Window();
  window.document.body.innerHTML = await renderPageHtml();
  return window.document;
};

const originalPlace = { ...fixture.place };
afterEach(() => {
  Object.assign(fixture.place, originalPlace);
  fixture.neighbors = [];
  fixture.incidents = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('place preview marker', () => {
  it.each([
    'https://yandex.ru/maps/org/123/?from=source',
    'https://example.com/location/plan',
    undefined
  ])('preserves the resolved place URL %s on the root link', async (mapUrl) => {
    const place = testPlace({
      marker: 'fish',
      openingHours: { periods: [{ days: ['mon'], opensAt: '09:00', closesAt: '18:00' }] },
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
                  [38, 55],
                  [39, 55],
                  [38, 56],
                  [38, 55]
                ]
              ]
            }
          }
        ]
      }
    });
    const container = await createAstroContainer();
    const html = await container.renderToString(PlacePreview, {
      props: { place: { ...place, mapUrl: mapUrl ?? place.mapUrl } }
    });
    const window = new Window();
    try {
      window.document.body.innerHTML = html;
      const preview = window.document.querySelector('map-preview');
      const template = preview?.querySelector('template');
      const marker = template?.content.querySelector('a');
      const image = marker?.querySelector('img');
      expect(marker?.getAttribute('href')).toBe(
        mapUrl ?? 'https://yandex.ru/maps/?pt=38,55&z=18&l=map'
      );
      expect({
        rootLink: template?.content.firstElementChild === marker,
        imageInTemplateOnly: !preview?.querySelector('img') && !!image,
        imageAttributeOrder: image
          ?.getAttributeNames()
          .filter((name) => ['sizes', 'srcset', 'src'].includes(name)),
        imageDraggable: image?.getAttribute('draggable'),
        hidden: marker?.hasAttribute('aria-hidden'),
        tabIndex: marker?.tabIndex,
        target: marker?.getAttribute('target'),
        rel: marker?.getAttribute('rel'),
        draggable: marker?.getAttribute('draggable'),
        named: marker?.getAttribute('aria-label')?.includes(place.name),
        titled: marker?.getAttribute('title')?.includes(place.name)
      }).toMatchInlineSnapshot(`
        {
          "draggable": "false",
          "hidden": false,
          "imageAttributeOrder": [
            "src",
          ],
          "imageDraggable": "false",
          "imageInTemplateOnly": true,
          "named": true,
          "rel": "noopener noreferrer",
          "rootLink": true,
          "tabIndex": 0,
          "target": "_blank",
          "titled": true,
        }
      `);
      expect(image?.getAttribute('src')).toBe(PLACE_MARKER_IMAGES.fish.src);
      expect(image).toMatchObject({
        width: PLACE_MARKER_IMAGES.fish.width,
        height: PLACE_MARKER_IMAGES.fish.height,
        alt: ''
      });
      expect(marker?.querySelector('.place-marker-badge--hours')).toBeTruthy();
      expect(JSON.parse(preview?.getAttribute('data-preview') ?? '{}')).toMatchObject({
        coordinates: place.coordinates,
        geometry: place.geometry,
        openingHours: place.openingHours,
        interactive: true
      });
    } finally {
      await window.happyDOM.close();
    }
  });
});

describe('/map/[slug]/', () => {
  it('renders static closure and preview annotation without schedule scripts', async () => {
    fixture.place.availability = 'closed';
    fixture.place.manualClosure = true;
    const document = await renderPage();
    const marker = document
      .querySelector('map-preview')
      ?.querySelector('template')
      ?.content.querySelector('a');
    expect({
      label: document.querySelector('.place-availability')?.textContent?.trim(),
      hours: Boolean(document.querySelector('place-opening-hours')),
      cross: Boolean(marker?.querySelector('.place-marker-badge--closed')),
      link: marker?.getAttribute('href'),
      accessibleName: marker?.getAttribute('aria-label')
    }).toMatchInlineSnapshot(`
      {
        "accessibleName": "Открыть карту: Яблоневый сад, Закрыто",
        "cross": true,
        "hours": false,
        "label": "Закрыто",
        "link": "https://yandex.ru/maps/?pt=37.724333,55.06371",
      }
    `);
  });
  it('uses the same bounded point in preview and JSON-LD and preserves an explicit map URL', async () => {
    const coordinates = { lat: 55.06070312345, lng: 37.74689498765 };
    const mapUrl = 'https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor';
    fixture.place.coordinates = coordinates;
    fixture.place.mapUrl = mapUrl;
    const document = await renderPage();
    const graph = readSchemaGraph(document);
    const schema = graph.find((node) => node['@type'] === 'Place');
    const url = fixture.place.canonical;
    expect(schema).toMatchObject({ '@id': `${url}#place`, mainEntityOfPage: { '@id': url } });
    expect(graph.find((node) => node['@type'] === 'WebPage')).toMatchObject({
      '@id': url,
      mainEntity: { '@id': `${url}#place` },
      breadcrumb: { '@id': graph.find((node) => node['@type'] === 'BreadcrumbList')?.['@id'] }
    });
    const preview = JSON.parse(
      document.querySelector('map-preview')!.getAttribute('data-preview')!
    );
    expect(
      document
        .querySelector('map-preview')
        ?.querySelector('template')
        ?.content.querySelector('a')
        ?.getAttribute('href')
    ).toBe(mapUrl);

    expect({
      preview: preview.coordinates,
      geo: schema?.geo,
      json: buildPlaceMapPublicPayload([fixture.place]).places[0]?.coordinates,
      markdown: toPlaceMarkdownPublic(fixture.place).map.coordinates,
      sameAs: schema?.sameAs,
      source: coordinates
    }).toMatchInlineSnapshot(`
      {
        "geo": {
          "@type": "GeoCoordinates",
          "latitude": 55.06070312,
          "longitude": 37.74689499,
        },
        "json": [
          37.74689499,
          55.06070312,
        ],
        "markdown": {
          "lat": 55.06070312,
          "lng": 37.74689499,
        },
        "preview": {
          "lat": 55.06070312,
          "lng": 37.74689499,
        },
        "sameAs": "https://yandex.ru/maps/?pt=37.74689498765,55.06070312345&source=editor",
        "source": {
          "lat": 55.06070312345,
          "lng": 37.74689498765,
        },
      }
    `);
  });

  it.each([true, false])('offers general-map focus only when showOnMap is %s', async (visible) => {
    fixture.place.showOnMap = visible;
    const document = await renderPage();
    expect(!!document.querySelector('a[href="/map/?h=apple-garden"]')).toBe(visible);
    expect(document.querySelector('map-preview template')?.innerHTML).toContain(
      fixture.place.mapUrl
    );
    expect(document.querySelector('meta[name="robots"][content*="noindex"]')).toBeFalsy();
    expect(
      z
        .object({ interactive: z.boolean(), copyrightsPosition: z.string() })
        .parse(JSON.parse(document.querySelector('map-preview')!.getAttribute('data-preview')!))
    ).toMatchInlineSnapshot(`
      {
        "copyrightsPosition": "bottom right",
        "interactive": true,
      }
    `);
  });
  it('keeps hours before prose and the address below the preview outside the article', async () => {
    fixture.place.openingHours = {
      periods: [{ days: ['mon'], opensAt: '09:00', closesAt: '18:00' }]
    };
    const document = await renderPage();
    const article = document.querySelector('article');
    const figure = document.querySelector('aside figure');
    expect({
      hoursBeforeBody: !!article?.querySelector(
        'place-availability:has(dl) + [data-pagefind-body]'
      ),
      bodyRendered:
        article?.querySelector('[data-pagefind-body]')?.textContent === fixture.place.body,
      summaryRendered: article?.textContent.replace(/\s/g, ' ').includes(fixture.place.summary),
      addressInArticle: article?.textContent.includes(fixture.place.address!),
      addressAfterPreview:
        figure?.querySelector('.place-preview ~ figcaption')?.textContent === fixture.place.address,
      actionsByHeading: !!document
        .querySelector('h1')
        ?.parentElement?.querySelector(
          'nav[aria-label="Действия с местом"] a[href="/map/?h=apple-garden"]'
        )
    }).toMatchInlineSnapshot(`
      {
        "actionsByHeading": true,
        "addressAfterPreview": true,
        "addressInArticle": false,
        "bodyRendered": true,
        "hoursBeforeBody": true,
        "summaryRendered": false,
      }
    `);
  });

  it('pre-renders active and upcoming notices with focusable sources and only nearby transitions', async () => {
    fixture.place.availability = 'closed';
    fixture.place.closureSnapshot = { buildMs: Date.parse('2026-12-07T10:00:00+03:00') };
    fixture.place.closures = [
      {
        start: Date.parse('2026-11-15T00:00:00+03:00'),
        startIso: '2026-11-15',
        sourceUrl: '/news/source/'
      },
      {
        start: Date.parse('2026-12-06T18:30:00+03:00'),
        startIso: '2026-12-06T18:30:00+03:00',
        end: Date.parse('2026-12-08T00:00:00+03:00'),
        endIso: '2026-12-07'
      },
      {
        start: Date.parse('2026-12-08T10:00:00+03:00'),
        startIso: '2026-12-08T10:00:00+03:00',
        end: Date.parse('2026-12-08T14:00:00+03:00'),
        endIso: '2026-12-08T14:00:00+03:00',
        sourceUrl: 'https://example.com/announcement/'
      },
      {
        start: Date.parse('2026-12-12T00:00:00+03:00'),
        startIso: '2026-12-12',
        end: Date.parse('2026-12-15T00:00:00+03:00'),
        endIso: '2026-12-14'
      }
    ];
    const document = await renderPage();
    const card = document.querySelector('place-availability')!;
    const rows = [...card.querySelectorAll('[data-place-closure]')];
    expect({
      hasManualLabel: Boolean(document.querySelector('.place-availability')),
      hasHours: Boolean(card.querySelector('dl')),
      heading: card.querySelector('h2')?.textContent,
      rows: rows.map((row) => ({
        text: [...row.querySelectorAll('[data-closure-active], [data-closure-upcoming]')]
          .filter((label) => !label.hasAttribute('hidden'))
          .map((label) => label.textContent.trim().replaceAll('\u00a0', ' ')),
        href: row.querySelector('a')?.getAttribute('href'),
        tabIndex: row.querySelector('a')?.tabIndex,
        start: row.getAttribute('data-closure-start') ?? undefined,
        end: row.getAttribute('data-closure-end') ?? undefined
      }))
    }).toMatchInlineSnapshot(`
      {
        "hasHours": false,
        "hasManualLabel": false,
        "heading": "Будет закрыто",
        "rows": [
          {
            "end": undefined,
            "href": "/news/source/",
            "start": undefined,
            "tabIndex": 0,
            "text": [
              "Временно закрыто с 15 ноября",
              "Дата открытия неизвестна.",
            ],
          },
          {
            "end": "1796677200000",
            "href": undefined,
            "start": undefined,
            "tabIndex": undefined,
            "text": [
              "Временно закрыто с 18:30 6 декабря по 7 декабря включительно",
            ],
          },
          {
            "end": undefined,
            "href": "https://example.com/announcement/",
            "start": "1796713200000",
            "tabIndex": 0,
            "text": [
              "8 декабря, с 10:00 до 14:00",
            ],
          },
          {
            "end": undefined,
            "href": undefined,
            "start": undefined,
            "tabIndex": undefined,
            "text": [
              "12–14 декабря включительно",
            ],
          },
        ],
      }
    `);
  });

  it.each([false, true])(
    'updates the warning and hours together across start, pageshow and end (closed at build: %s)',
    async (closedAtBuild) => {
      const startIso = '2026-12-08T10:00:00+03:00';
      const endIso = '2026-12-08T14:00:00+03:00';
      const start = Date.parse(startIso);
      const end = Date.parse(endIso);
      const openingHours = {
        periods: [{ days: ['tue'], opensAt: '07:00', closesAt: '23:00' }]
      } satisfies PlaceOpeningHours;
      fixture.place.closures = [{ start, end, startIso, endIso, sourceUrl: '/news/source/' }];
      fixture.place.availability = closedAtBuild ? 'closed' : undefined;
      fixture.place.closureSnapshot = {
        buildMs: closedAtBuild ? start : start - 60_000,
        runtimeOpeningHours: closedAtBuild ? openingHours : undefined
      };
      fixture.place.openingHours = closedAtBuild ? undefined : openingHours;
      const html = await renderPageHtml();

      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(closedAtBuild ? start : start - 1);
      const window = new Window();
      const timer = vi.spyOn(window, 'setTimeout');
      vi.stubGlobal('HTMLElement', window.HTMLElement);
      vi.stubGlobal('customElements', window.customElements);
      window.document.body.innerHTML = html;
      const card = window.document.querySelector('place-availability')!;
      const status = card.querySelector('[data-place-opening-status]')!;
      const hours = card.querySelector('dl')!;
      expect(hours.hasAttribute('hidden')).toBe(closedAtBuild);
      definePlaceAvailabilityElement('place-availability');
      const readCard = () => ({
        visibleGroup:
          card
            .querySelector('[data-place-closure-group]:not([hidden])')
            ?.getAttribute('data-place-closure-group') ?? undefined,
        showsHours: !hours.hasAttribute('hidden'),
        title: status.getAttribute('title'),
        accessibleText: card.querySelector('[aria-live]')?.textContent
      });

      if (!closedAtBuild) {
        expect(readCard()).toMatchInlineSnapshot(`
          {
            "accessibleText": "Открыто до 10:00",
            "showsHours": true,
            "title": "Открыто до 10:00",
            "visibleGroup": "upcoming",
          }
        `);
        const [refresh, delay] = timer.mock.calls[0]!;
        expect(delay).toBe(1);
        vi.setSystemTime(start);
        if (typeof refresh !== 'function') {
          throw new Error('Expected a scheduled refresh');
        }
        refresh();
      }
      expect(readCard()).toMatchInlineSnapshot(`
        {
          "accessibleText": "",
          "showsHours": false,
          "title": "",
          "visibleGroup": "active",
        }
      `);
      expect(card.querySelector('[data-closure-active]:not([hidden])')?.textContent).toContain(
        'Временно закрыто'
      );

      vi.setSystemTime(end);
      window.dispatchEvent(new window.Event('pageshow'));
      expect(readCard()).toMatchInlineSnapshot(`
        {
          "accessibleText": "Открыто до 23:00",
          "showsHours": true,
          "title": "Открыто до 23:00",
          "visibleGroup": undefined,
        }
      `);
      await window.close();
    }
  );

  it('updates notices without hours and stops scheduling beyond the last nearby boundary', async () => {
    const endIso = '2026-12-08T14:00:00+03:00';
    const end = Date.parse(endIso);
    fixture.place.availability = 'closed';
    fixture.place.manualClosure = true;
    fixture.place.closureSnapshot = { buildMs: end - 60_000 };
    fixture.place.closures = [
      { start: Date.parse('2026-12-08T00:00:00+03:00'), startIso: '2026-12-08', end, endIso },
      { start: Date.parse('2026-12-12T00:00:00+03:00'), startIso: '2026-12-12' }
    ];
    const html = await renderPageHtml();
    const window = new Window();
    const timer = vi.spyOn(window, 'setTimeout');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(end);
    vi.stubGlobal('HTMLElement', window.HTMLElement);
    vi.stubGlobal('customElements', window.customElements);
    window.document.body.innerHTML = html;
    definePlaceAvailabilityElement('place-availability');

    expect({
      manualLabel: window.document.querySelector('.place-availability')?.textContent,
      visibleGroup: window.document
        .querySelector('[data-place-closure-group]:not([hidden])')
        ?.getAttribute('data-place-closure-group'),
      hasHours: Boolean(window.document.querySelector('[data-place-hours]')),
      timers: timer.mock.calls.length
    }).toMatchInlineSnapshot(`
      {
        "hasHours": false,
        "manualLabel": "Закрыто",
        "timers": 0,
        "visibleGroup": "upcoming",
      }
    `);
    await window.close();
  });

  it('renders a minimal hidden place with summary and no no-JS map fallback', async () => {
    fixture.place.showOnMap = false;
    fixture.place.body = '';
    fixture.place.address = undefined;
    const document = await renderPage();
    const preview = document.querySelector('map-preview');
    expect({
      summaryRendered:
        document.querySelector('article [data-pagefind-body]')?.textContent.replace(/\s/g, ' ') ===
        fixture.place.summary,
      emptyBlocks: document.querySelectorAll(
        'article dl, aside figcaption, nav[aria-label="Действия с местом"], aside section'
      ).length,
      fallback: !!preview?.querySelector('[data-fallback], a'),
      markerUrl: preview
        ?.querySelector('template')
        ?.content.querySelector('a')
        ?.getAttribute('href')
    }).toMatchInlineSnapshot(`
      {
        "emptyBlocks": 0,
        "fallback": false,
        "markerUrl": "https://yandex.ru/maps/?pt=37.724333,55.06371",
        "summaryRendered": true,
      }
    `);
  });

  it.each([true, false])(
    'keeps contact actions accessible when showOnMap is %s',
    async (visible) => {
      fixture.place.showOnMap = visible;
      fixture.place.contact = { id: 'food/cafe', url: '/sarafan/food/cafe/' };
      const document = await renderPage();
      const actions = document.querySelector('nav[aria-label="Действия с местом"]');
      expect(actions?.querySelectorAll('a').length).toBe(visible ? 2 : 1);
      expect(actions?.querySelector('a[href="/sarafan/food/cafe/"]')).toBeTruthy();
      expect(
        [...actions!.querySelectorAll('a')].every(
          (link) =>
            !!link.getAttribute('aria-label') &&
            !!link.getAttribute('title') &&
            link.getAttribute('tabindex') !== '-1'
        )
      ).toBe(true);
    }
  );

  it('renders nearby links and accessible lifecycle status outside the indexed body without JS', async () => {
    fixture.place.showOnMap = false;
    fixture.neighbors = [
      { slug: 'planned-place', status: 'planned', marker: 'kpp' },
      { slug: 'construction-place', status: 'underConstruction', marker: 'construction' }
    ];
    const document = await renderPage();
    const nearby = document.querySelector('section[aria-labelledby="nearby-heading"]');
    for (const neighbor of fixture.neighbors) {
      const image = nearby?.querySelector(`a[href="/map/${neighbor.slug}/"] img`);
      const expected = PLACE_MARKER_IMAGES[neighbor.marker!];
      expect(image?.getAttribute('src')).toBe(expected.src);
      expect(image).toMatchObject({
        width: expected.width,
        height: expected.height,
        alt: ''
      });
    }
    expect(
      [...nearby!.querySelectorAll('li a')].map((link) => ({
        href: link.getAttribute('href'),
        name: link
          .querySelector(':scope > span:not([aria-hidden])')
          ?.textContent.replace(/\s+/g, ' ')
          .trim(),
        excludedFromIndex: !!link.closest('[data-pagefind-ignore="all"]'),
        insideIndexedBody: !!link.closest('[data-pagefind-body]'),
        hiddenFromAccessibility: !!link.closest('[hidden], [aria-hidden="true"], template'),
        statusHiddenFromAccessibility: !!link
          .querySelector(':scope > span:not([aria-hidden]) > span:last-child')
          ?.closest('[hidden], [aria-hidden="true"]')
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "excludedFromIndex": true,
          "hiddenFromAccessibility": false,
          "href": "/map/construction-place/",
          "insideIndexedBody": false,
          "name": "construction-place, Строится",
          "statusHiddenFromAccessibility": false,
        },
        {
          "excludedFromIndex": true,
          "hiddenFromAccessibility": false,
          "href": "/map/planned-place/",
          "insideIndexedBody": false,
          "name": "planned-place, Планируется",
          "statusHiddenFromAccessibility": false,
        },
      ]
    `);
  });

  it('renders compact incoming news links outside the indexed body without excerpts', async () => {
    const document = await renderPage();

    expect({
      hasBacklink: !!document.querySelector('a[href="/news/2026/05/apple-garden/"]'),
      excludedFromIndex: !!document
        .querySelector('a[href="/news/2026/05/apple-garden/"]')
        ?.closest('[data-pagefind-ignore="all"]'),
      hasExcerpt: document.body.textContent.includes('Жители высадили первые яблони.')
    }).toMatchInlineSnapshot(`
      {
        "excludedFromIndex": true,
        "hasBacklink": true,
        "hasExcerpt": false,
      }
    `);
  });

  it.each([1, 30])(
    'keeps the primary content together and the mobile navigation order with %i paragraphs',
    async (paragraphs) => {
      fixture.place.body = Array.from(
        { length: paragraphs },
        () => 'Описание места для посетителей.'
      ).join('\n\n');
      fixture.incidents = [
        testRelatedStatus('current-incident', { kind: 'incident' }),
        testRelatedStatus('current-work', {}),
        testRelatedStatus('future', { started_at: '06.11.2026' }),
        testRelatedStatus('ended', { ended_at: '05.11.2026 11:00' }),
        testRelatedStatus('indirect', { affected_places: [] }, '@club')
      ];
      const place = testRelatedPlace(fixture.incidents);
      fixture.place.slug = 'club';
      fixture.neighbors = [{ slug: 'neighbor', status: 'planned', marker: 'kpp' }];
      fixture.place.backlinks = {
        ...place.backlinks,
        news: Array.from({ length: 4 }, (_, index) => ({
          ...originalPlace.backlinks.news[0]!,
          sourceId: `news-${index}`,
          htmlUrl: `/news/item-${index}/`,
          mentionedAt: '2026-11-05T09:00:00+03:00'
        })),
        kb: Array.from({ length: 5 }, (_, index) => ({
          section: 'kb',
          kind: 'guide',
          sourceId: `/kb/item-${index}/`,
          title: `Справка ${index}`,
          htmlUrl: `/kb/item-${index}/`,
          markdownUrl: `/kb/item-${index}/index.md`,
          excerpt: 'Hidden KB excerpt'
        }))
      };
      const document = await renderPage();
      const layout = document.querySelector('.place-layout')!;
      expect({
        primaryFlow: [...layout.querySelector('.place-main')!.children].map((node) =>
          node.tagName.toLowerCase()
        ),
        lowerNavigationOrder: [
          ...layout.querySelectorAll(
            'aside, section[aria-labelledby="nearby-heading"], section[aria-labelledby="place-knowledge"], section[aria-labelledby="place-history"]'
          )
        ].map((node) => node.getAttribute('aria-label') ?? node.getAttribute('aria-labelledby')),
        neighborsOutsideLocation: !document.querySelector(
          'aside section[aria-labelledby="nearby-heading"]'
        ),
        alerts: document.querySelectorAll('.place-alerts li').length,
        kb: document.querySelectorAll('[aria-labelledby="place-knowledge"] a').length,
        history: document.querySelectorAll('[aria-labelledby="place-history"] li').length,
        calendarLink: document.querySelector('.place-alerts a')?.getAttribute('href'),
        indexedRelated: [...document.querySelectorAll('.place-alerts a, .place-related a')].some(
          (link) =>
            !link.closest('[data-pagefind-ignore="all"]') || !!link.closest('[data-pagefind-body]')
        ),
        maintenanceCompletionNote:
          document.querySelector('.place-related')?.textContent.includes('Заявленный период') ||
          document.querySelector('.place-related')?.textContent.includes('Завершено'),
        hiddenExcerpts: !document.body.textContent.includes('Hidden KB excerpt'),
        clientClock: !!document.querySelector(
          '.place-alerts [data-status-windows], .place-alerts script, .place-related script'
        )
      }).toMatchInlineSnapshot(`
      {
        "alerts": 3,
        "calendarLink": "/status/calendar/2026/11/#2026-11-05",
        "clientClock": false,
        "hiddenExcerpts": true,
        "history": 3,
        "indexedRelated": false,
        "kb": 3,
        "lowerNavigationOrder": [
          "Расположение",
          "nearby-heading",
          "place-knowledge",
          "place-history",
        ],
        "maintenanceCompletionNote": false,
        "neighborsOutsideLocation": true,
        "primaryFlow": [
          "header",
          "section",
          "article",
        ],
      }
    `);
    }
  );

  it('omits all empty related sections and separators', async () => {
    fixture.place.backlinks = testRelatedPlace().backlinks;
    const document = await renderPage();
    expect(
      document.querySelector(
        '.place-alerts, .place-related, section[aria-labelledby="nearby-heading"]'
      )
    ).toBeFalsy();
  });
});
