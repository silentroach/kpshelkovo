import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';

import { preprocessSiteMarkdown } from '@/lib/markdown/render';

import { buildEventCalendar } from '../calendar-projection';
import { buildEventIcs } from '../ics';
import { mapRawEvent } from '../mapper';
import {
  buildEventMarkdown,
  buildEventsDayMarkdown,
  buildEventsMonthMarkdown,
  buildEventsRootMarkdown
} from '../markdown';
import { buildEventNewsLinks, buildEventsPublicPayload, toEventPublic } from '../public';
import { buildEventsPublicJsonSchema, EventsPublicPayloadSchema } from '../public-schema';
import { RawEventSchema } from '../raw-schema';
import type { RawEventInput } from '../raw-schema';
import { buildEventJsonLd } from '../seo';

const site = 'https://kpshelkovo.online';
const event = (id: string, starts: string, extra: Partial<RawEventInput> = {}) =>
  mapRawEvent({
    id,
    body: 'Полное описание. [Запись](https://example.com/register).\n\nНужна группа от пяти человек.',
    data: RawEventSchema.parse({
      title: id,
      slug: id,
      category: 'workshops',
      starts_at: starts,
      source_url: 'https://example.com/source',
      ...extra
    })
  });

describe('event public representations', () => {
  it('publishes one full record per event with source, news backlinks and actual export availability', () => {
    const records = [
      event('period', '30.12.2026', { through: '03.01.2027', status: 'cancelled' }),
      event('date', '01.01.2027', { status: 'conditional', price: '600 / 800 / 1000 ₽' }),
      event('timed', '01.01.2027 21:00'),
      event('night', '01.01.2027 21:00', { ends_at: '02.01.2027 02:00' })
    ];
    const links = buildEventNewsLinks([
      { url: '/news/2026/12/announcement/', eventIds: ['period', 'period', 'date'] },
      { url: '/news/2026/12/cancellation/', eventIds: ['period'] }
    ]);
    const payload = EventsPublicPayloadSchema.parse(
      JSON.parse(JSON.stringify(buildEventsPublicPayload(records, site, links)))
    );
    expect(
      payload.events.map((item) => ({
        id: item.id,
        precision: item.timePrecision,
        start: item.startsAt,
        end: item.timePrecision === 'datetime' ? item.endsAt : item.through,
        status: item.status,
        ics: item.icsUrl,
        news: item.newsUrls
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "end": "2027-01-03",
          "ics": "https://kpshelkovo.online/events/calendar/period.ics",
          "id": "period",
          "news": [
            "https://kpshelkovo.online/news/2026/12/announcement/",
            "https://kpshelkovo.online/news/2026/12/cancellation/",
          ],
          "precision": "date",
          "start": "2026-12-30",
          "status": "cancelled",
        },
        {
          "end": undefined,
          "ics": undefined,
          "id": "date",
          "news": [
            "https://kpshelkovo.online/news/2026/12/announcement/",
          ],
          "precision": "date",
          "start": "2027-01-01",
          "status": "conditional",
        },
        {
          "end": undefined,
          "ics": "https://kpshelkovo.online/events/calendar/timed.ics",
          "id": "timed",
          "news": [],
          "precision": "datetime",
          "start": "2027-01-01T21:00:00+03:00",
          "status": "announced",
        },
        {
          "end": "2027-01-02T02:00:00+03:00",
          "ics": "https://kpshelkovo.online/events/calendar/night.ics",
          "id": "night",
          "news": [],
          "precision": "datetime",
          "start": "2027-01-01T21:00:00+03:00",
          "status": "announced",
        },
      ]
    `);
    expect(
      payload.events.every(
        (item) => item.sourceUrl === records[0]?.sourceUrl && item.bodyMarkdown === records[0]?.body
      )
    ).toBe(true);
    expect(payload.events[1]?.price).toBe('600 / 800 / 1000 ₽');
    expect(buildEventsPublicJsonSchema(site).$id).toBe(`${site}/events/schemas/events.schema.json`);
  });

  it('does not manufacture an ICS URL from precision or expose domain-only values', () => {
    const timed = event('timed', '01.01.2027 21:00');
    const published = toEventPublic({ ...timed, icsUrl: undefined }, site);
    expect(published.icsUrl).toBeUndefined();
    expect(Object.keys(JSON.parse(JSON.stringify(published)))).toMatchInlineSnapshot(`
      [
        "id",
        "url",
        "title",
        "category",
        "status",
        "sourceUrl",
        "bodyMarkdown",
        "newsUrls",
        "timePrecision",
        "startsAt",
      ]
    `);
  });

  it('retains all known optional card details in JSON', () => {
    const record = event('details', '01.01.2027', {
      audience: '12+',
      location: 'Площадка',
      coordinates: { lat: -45, lng: 170 },
      organizer: 'Организатор',
      performer: [{ name: 'Исполнитель', type: 'person' }]
    });
    const item = toEventPublic(record, site);
    expect({
      audience: item.audience,
      location: item.location,
      coordinates: item.coordinates,
      organizer: item.organizer,
      performer: item.performer
    }).toMatchInlineSnapshot(`
        {
          "audience": "12+",
          "coordinates": {
            "lat": -45,
            "lng": 170,
          },
          "location": "Площадка",
          "organizer": {
            "name": "Организатор",
            "type": "organization",
          },
          "performer": [
            {
              "name": "Исполнитель",
              "type": "person",
            },
          ],
        }
      `);
  });

  it('links month and root readers to day Markdown and preserves the selected month', () => {
    const calendar = buildEventCalendar([event('period', '30.12.2026', { through: '03.01.2027' })]);
    const month = calendar.months[1]!;
    const markdown = buildEventsMonthMarkdown(month, site);
    expect(buildEventsRootMarkdown(month, site)).toBe(markdown);
    for (const path of [
      '2027/01/01/index.md',
      '2027/01/03/index.md',
      'events.json',
      'schemas/events.schema.json'
    ]) {
      expect(markdown).toContain(`${site}/events/${path}`);
    }
    expect(buildEventsRootMarkdown(undefined, site)).not.toContain('/events/202');
    expect(markdown).not.toMatch(/src\/|\.\.\//);
  });

  it('links every projected month and day to one detail Markdown in the start month', () => {
    const period = event('period', '30.12.2026', { through: '03.01.2027' });
    const calendar = buildEventCalendar([period]);
    for (const month of calendar.months) {
      const markdown = buildEventsMonthMarkdown(month, site);
      expect(markdown).toContain(`[period](${site}/events/2026/12/period/index.md)`);
      expect(buildEventsDayMarkdown(month.days[0]!, site)).toContain(
        `${site}${period.url}index.md`
      );
    }
    expect(toEventPublic(period, site).url).toBe(`${site}/events/2026/12/period/`);
  });

  it('keeps days brief and moves full body, period, state and source to detail without cancelled ICS', () => {
    const period = event('period', '30.12.2026', { through: '03.01.2027', status: 'cancelled' });
    const calendar = buildEventCalendar([period]);
    const markdown = buildEventMarkdown(period, site);
    for (const value of [
      '2026-12-30',
      '2027-01-03',
      'Отменено',
      period.sourceUrl,
      'https://example.com/register',
      'Нужна группа от пяти человек.',
      `${site}${period.url}`
    ]) {
      expect(markdown).toContain(value);
    }
    expect(markdown).not.toContain('.ics');
    for (const day of calendar.days) {
      const summary = buildEventsDayMarkdown(day, site);
      expect(summary).toContain(`${site}${period.url}index.md`);
      expect(summary).toContain('Отменено');
      expect(summary).not.toContain('Нужна группа');
      expect(summary).not.toContain(period.sourceUrl);
      expect(summary).not.toContain('.ics');
    }
  });

  it('does not invent hours for date-only Markdown and publishes conditional timed export', () => {
    const records = [
      event('date', '01.01.2027'),
      event('timed', '01.01.2027 18:00', { status: 'conditional' })
    ];
    const markdown = records.map((record) => buildEventMarkdown(record, site)).join('\n');
    for (const value of ['время уточняется', 'При наборе группы', '/events/calendar/timed.ics']) {
      expect(markdown).toContain(value);
    }
    expect(markdown).not.toContain('/events/calendar/date.ics');
    expect(markdown).not.toContain('20:00');
  });
});

describe('shared Event JSON-LD', () => {
  it('preserves supplied location text and coordinates without inventing unknown place fields', () => {
    const locations = [
      { location: 'Площадка, д. Дубечино' },
      { location: 'Площадка, д. Дубечино', coordinates: { lat: 55, lng: 37 } },
      { coordinates: { lat: 55, lng: 37 } }
    ].map(
      (fields) =>
        JSON.parse(JSON.stringify(buildEventJsonLd(event('place', '01.01.2027', fields), site)))
          .location
    );
    expect(locations).toMatchInlineSnapshot(`
      [
        {
          "@type": "Place",
          "address": "Площадка, д. Дубечино",
          "name": "Площадка, д. Дубечино",
        },
        {
          "@type": "Place",
          "address": "Площадка, д. Дубечино",
          "geo": {
            "@type": "GeoCoordinates",
            "latitude": 55,
            "longitude": 37,
          },
          "name": "Площадка, д. Дубечино",
        },
        {
          "@type": "Place",
          "geo": {
            "@type": "GeoCoordinates",
            "latitude": 55,
            "longitude": 37,
          },
        },
      ]
    `);
  });

  it('extracts the whole formatted body as plain text while retaining state and participation terms', () => {
    const record = event('formatted', '01.01.2027', {
      status: 'conditional',
      price: '600 ₽',
      audience: '12+'
    });
    const body = preprocessSiteMarkdown(
      '**Мастер-класс** с [организатором](/people/organizer/).\n\n' +
        'Запись: [+7 999 123-45-67](tel:+79991234567).\n\n' +
        '- Нужна группа от *пяти* человек.\n- Принесите `фартук`.'
    ).markdown;
    expect(buildEventJsonLd({ ...record, body }, site).description).toMatchInlineSnapshot(
      `"При наборе группы. Мастер-класс с организатором. Запись: +7 999 123-45-67. Нужна группа от пяти человек. Принесите фартук. Цена: 600 ₽. Участники: 12+."`
    );
  });

  it('keeps canonical identity across projected days and inclusive date-only end', () => {
    const period = event('period', '30.12.2026', { through: '03.01.2027', status: 'cancelled' });
    const docs = buildEventCalendar([period]).days.map((day) =>
      buildEventJsonLd(day.events[0]!, site)
    );
    expect(new Set(docs.map((doc) => doc['@id'])).size).toBe(1);
    expect({
      id: docs[0]?.['@id'],
      url: docs[0]?.url,
      page: docs[0]?.mainEntityOfPage,
      start: docs[0]?.startDate,
      end: docs[0]?.endDate,
      status: docs[0]?.eventStatus
    }).toMatchInlineSnapshot(`
      {
        "end": "2027-01-03",
        "id": "https://kpshelkovo.online/events/2026/12/period/#event",
        "page": "https://kpshelkovo.online/events/2026/12/period/",
        "start": "2026-12-30",
        "status": "https://schema.org/EventCancelled",
        "url": "https://kpshelkovo.online/events/2026/12/period/",
      }
    `);
  });

  it('keeps conditional uncertainty while using the shared export end in JSON-LD', () => {
    const record = event('conditional', '01.01.2027 18:00', {
      status: 'conditional',
      price: '600 / 800 / 1000 ₽'
    });
    const doc = JSON.parse(JSON.stringify(buildEventJsonLd(record, site)));
    expect({
      status: doc.eventStatus,
      end: doc.endDate,
      offers: doc.offers,
      location: doc.location
    }).toMatchInlineSnapshot(`
      {
        "end": "2027-01-01T17:00:00.000Z",
        "location": undefined,
        "offers": undefined,
        "status": undefined,
      }
    `);
    expect(doc.description).toContain('При наборе группы.');
    expect(doc.description).toContain('Нужна группа от пяти человек.');
  });

  it('leaves the JSON-LD context to the page graph', () => {
    expect(buildEventJsonLd(event('date', '01.01.2027'), site)).not.toHaveProperty('@context');
  });

  it('omits the end when only a single date is known', () => {
    expect(buildEventJsonLd(event('date', '01.01.2027'), site)).toMatchObject({
      startDate: '2027-01-01',
      endDate: undefined
    });
  });

  it.each([
    { starts: '01.01.2027 20:00', end: '2027-01-01T22:00:00+03:00' },
    { starts: '31.12.2026 23:30', end: '2027-01-01T01:30:00+03:00' }
  ])('uses the same two-hour interval in JSON-LD and ICS from $starts', ({ starts, end }) => {
    const record = {
      ...event('timed', starts),
      body: preprocessSiteMarkdown('Примерная длительность: четыре часа.').markdown
    };
    const before = JSON.stringify(record);
    const endDate = z.string().parse(buildEventJsonLd(record, site).endDate);
    expect(new Date(endDate).toISOString()).toBe(new Date(end).toISOString());
    expect(Date.parse(endDate) - Date.parse(record.startsIso)).toBe(7_200_000);
    const icsEnd = new Date(endDate).toISOString().replace(/[-:]|\.\d{3}/g, '');
    expect(buildEventIcs(record, site, new Date('2026-01-01T00:00:00Z'))).toContain(
      `DTEND:${icsEnd}\r\n`
    );
    expect(JSON.stringify(record)).toBe(before);
    expect(toEventPublic(record, site)).toMatchObject({
      timePrecision: 'datetime',
      endsAt: undefined
    });
  });

  it('prefers an explicit short interval over the two-hour fallback', () => {
    const record = event('short', '13.11.2026 12:00', { ends_at: '13.11.2026 12:30' });
    const doc = JSON.parse(JSON.stringify(buildEventJsonLd(record, site)));
    expect(doc.endDate).toBe('2026-11-13T12:30:00+03:00');
  });
});
