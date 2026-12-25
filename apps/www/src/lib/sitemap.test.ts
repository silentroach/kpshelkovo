import { ChangeFreqEnum } from '@astrojs/sitemap';
import { describe, expect, it } from 'vitest';

import {
  applySitemapMetadata,
  buildSitemapMetadataIndex,
  shouldIncludeSitemapPage
} from './sitemap';

describe('shouldIncludeSitemapPage', () => {
  it.each([
    '/profile/',
    '/profile',
    '/profile/index.html',
    '/profile/security/?a=1#fragment',
    '/profile/parcels/',
    '/profile/security/index.html'
  ])('excludes the account page at %s', (path) => {
    expect(shouldIncludeSitemapPage(`https://kpshelkovo.online${path}`)).toBe(false);
  });

  it('includes the regulation calculator', () => {
    expect(shouldIncludeSitemapPage('https://kpshelkovo.online/815/regulation/bullshit/')).toBe(
      true
    );
  });

  it('includes inventory contents but excludes offers and owners in every normalized URL form', () => {
    const contents = ['/ukogo/', '/ukogo/construction/', '/ukogo/construction/drill/'];
    const details = ['/ukogo/construction/drill/paid/', '/ukogo/owners/anna/'];
    for (const [paths, included] of [
      [contents, true],
      [details, false]
    ] as const) {
      for (const path of paths) {
        for (const url of [path, path.slice(0, -1), `${path}index`, `${path}index.html`]) {
          expect(shouldIncludeSitemapPage(`https://kpshelkovo.online${url}`), url).toBe(included);
        }
      }
    }
  });

  it('publishes status landing pages but excludes events and archives regardless of date', () => {
    expect({
      rootErrorPage: shouldIncludeSitemapPage('https://kpshelkovo.online/404/index.html'),
      status: shouldIncludeSitemapPage('https://kpshelkovo.online/status/'),
      statusService: shouldIncludeSitemapPage('https://kpshelkovo.online/status/electricity/'),
      statusHistory: shouldIncludeSitemapPage(
        'https://kpshelkovo.online/status/history/index.html'
      ),
      statusMonth: shouldIncludeSitemapPage('https://kpshelkovo.online/status/calendar/2026/08/'),
      statusYear: shouldIncludeSitemapPage('https://kpshelkovo.online/status/calendar/2026/'),
      statusIncident: shouldIncludeSitemapPage(
        'https://kpshelkovo.online/status/incidents/2026/08/outage/'
      ),
      futureIncident: shouldIncludeSitemapPage(
        'https://kpshelkovo.online/status/incidents/2030/08/maintenance/'
      )
    }).toMatchInlineSnapshot(`
      {
        "futureIncident": false,
        "rootErrorPage": false,
        "status": true,
        "statusHistory": false,
        "statusIncident": false,
        "statusMonth": false,
        "statusService": true,
        "statusYear": false,
      }
    `);
  });
});

describe('buildSitemapMetadataIndex', () => {
  it('uses publication and update dates for news pages and archives', () => {
    const index = buildSitemapMetadataIndex({
      newsArticles: [
        {
          url: '/news/2026/05/first/',
          publishedIso: '2026-05-02T10:00:00+03:00',
          updatedIso: '2026-05-04T12:30:00+03:00',
          year: 2026,
          month: 5,
          tags: [{ url: '/news/tags/дороги/' }]
        },
        {
          url: '/news/2026/04/older/',
          publishedIso: '2026-04-20T09:00:00+03:00',
          year: 2026,
          month: 4,
          tags: [{ url: '/news/tags/дороги/' }]
        }
      ],
      statusIncidents: [],
      settlements: [],
      meetings: [],
      kbPages: [],
      contacts: []
    });

    expect({
      home: index.get('/'),
      newsArchive: index.get('/news/archive/'),
      firstArticle: index.get('/news/2026/05/first/'),
      olderArticle: index.get('/news/2026/04/older/'),
      monthArchive: index.get('/news/2026/05/'),
      tag: index.get('/news/tags/дороги/')
    }).toMatchInlineSnapshot(`
      {
        "firstArticle": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-04T12:30:00+03:00",
        },
        "home": {
          "changefreq": "daily",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-04T12:30:00+03:00",
        },
        "monthArchive": {
          "changefreq": "daily",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-04T12:30:00+03:00",
        },
        "newsArchive": {
          "changefreq": "daily",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-04T12:30:00+03:00",
        },
        "olderArticle": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-04-20T09:00:00+03:00",
        },
        "tag": {
          "changefreq": "daily",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-04T12:30:00+03:00",
        },
      }
    `);
  });

  it('uses incident end/start dates and settlement source check dates', () => {
    const index = buildSitemapMetadataIndex(
      {
        newsArticles: [],
        statusIncidents: [
          {
            service: 'electricity',
            startedIso: '2026-05-01T08:00:00+03:00',
            endedIso: '2026-05-01T09:00:00+03:00'
          },
          {
            service: 'water',
            startedIso: '2026-05-03T14:00:00+03:00'
          }
        ],
        settlements: [
          {
            slug: 'river',
            sources: [{ dateChecked: '2026-04-03' }, { dateChecked: '2026-04-12' }]
          },
          {
            slug: 'forest',
            sources: [{ dateChecked: '2026-03-10' }]
          }
        ],
        meetings: [],
        kbPages: [],
        contacts: []
      },
      Date.parse('2026-06-02T12:00:00+03:00')
    );

    expect({
      home: index.get('/'),
      statusHistory: index.get('/status/history/'),
      statusYear: index.get('/status/calendar/2026/'),
      statusMay: index.get('/status/calendar/2026/05/'),
      statusJune: index.get('/status/calendar/2026/06/'),
      electricityService: index.get('/status/electricity/'),
      electricityIncident: index.get('/status/incidents/2026/05/electricity/'),
      compareHome: index.get('/815/compare/'),
      compareRating: index.get('/815/compare/rating/'),
      riverSettlement: index.get('/815/compare/settlements/river/')
    }).toMatchInlineSnapshot(`
      {
        "compareHome": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-04-12",
        },
        "compareRating": {
          "changefreq": "yearly",
          "excludeFromSitemap": undefined,
          "lastmod": undefined,
        },
        "electricityIncident": undefined,
        "electricityService": {
          "changefreq": "hourly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-01T09:00:00+03:00",
        },
        "home": {
          "changefreq": "daily",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-03T14:00:00+03:00",
        },
        "riverSettlement": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-04-12",
        },
        "statusHistory": undefined,
        "statusJune": undefined,
        "statusMay": undefined,
        "statusYear": undefined,
      }
    `);
    expect(index.has('/status/incidents/2026/05/water/')).toBe(false);
  });

  it('refreshes status navigation at the start of the Moscow year', () => {
    const index = buildSitemapMetadataIndex(
      {
        newsArticles: [],
        statusIncidents: [
          {
            service: 'electricity',
            startedIso: '2026-12-30T08:00:00+03:00',
            endedIso: '2026-12-30T09:00:00+03:00'
          }
        ],
        settlements: [],
        meetings: [],
        kbPages: [],
        contacts: []
      },
      Date.parse('2027-01-01T00:30:00+03:00')
    );

    expect({
      currentYear: index.get('/status/calendar/2027/'),
      history: index.get('/status/history/'),
      status: index.get('/status/')
    }).toMatchInlineSnapshot(`
      {
        "currentYear": undefined,
        "history": undefined,
        "status": {
          "changefreq": "hourly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-12-31T21:00:00.000Z",
        },
      }
    `);
  });

  it('uses meeting dates for detail pages without adding a section index', () => {
    const index = buildSitemapMetadataIndex({
      newsArticles: [],
      statusIncidents: [],
      settlements: [],
      meetings: [
        {
          url: '/meetings/updated/',
          dateIso: '2026-06-13T16:00:00+03:00',
          updatedIso: '2026-06-14T10:30:00+03:00'
        },
        {
          url: '/meetings/original/',
          dateIso: '2026-05-20'
        }
      ],
      kbPages: [],
      contacts: []
    });

    expect({
      updated: index.get('/meetings/updated/'),
      original: index.get('/meetings/original/'),
      section: index.get('/meetings/'),
      home: index.get('/')
    }).toMatchInlineSnapshot(`
      {
        "home": undefined,
        "original": {
          "changefreq": "yearly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-05-20",
        },
        "section": undefined,
        "updated": {
          "changefreq": "yearly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-06-14T10:30:00+03:00",
        },
      }
    `);
  });

  it('marks flagged kb pages as excluded from the sitemap', () => {
    const index = buildSitemapMetadataIndex({
      newsArticles: [],
      statusIncidents: [],
      settlements: [],
      meetings: [],
      kbPages: [
        {
          url: '/kb/public/',
          excludeFromSitemap: false
        },
        {
          url: '/kb/court/01/documents/',
          excludeFromSitemap: true
        }
      ],
      contacts: []
    });

    expect(
      applySitemapMetadata({ url: 'https://kpshelkovo.online/kb/court/01/documents/' }, index)
    ).toBeUndefined();
    expect(applySitemapMetadata({ url: 'https://kpshelkovo.online/kb/public/' }, index)).toEqual({
      url: 'https://kpshelkovo.online/kb/public/'
    });
  });

  it('uses the latest contact updated_at regardless of input order', () => {
    const contacts = [
      {
        category: 'fence',
        url: '/sarafan/fence/ivan-petrov-fence/',
        updatedIso: '2026-07-07'
      },
      {
        category: 'fence',
        url: '/sarafan/fence/sergey/',
        updatedIso: '2026-07-06'
      }
    ];
    const metadataByOrder = [contacts, contacts.toReversed()].map((orderedContacts) => {
      const index = buildSitemapMetadataIndex({
        newsArticles: [],
        statusIncidents: [],
        settlements: [],
        meetings: [],
        kbPages: [],
        contacts: orderedContacts
      });

      return {
        section: index.get('/sarafan/'),
        category: index.get('/sarafan/fence/'),
        contact: index.get('/sarafan/fence/ivan-petrov-fence/'),
        olderContact: index.get('/sarafan/fence/sergey/')
      };
    });
    const [newestFirst, newestLast] = metadataByOrder;

    expect(newestFirst).toEqual(newestLast);
    expect(newestFirst).toMatchInlineSnapshot(`
      {
        "category": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-07-07",
        },
        "contact": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-07-07",
        },
        "olderContact": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-07-06",
        },
        "section": {
          "changefreq": "monthly",
          "excludeFromSitemap": undefined,
          "lastmod": "2026-07-07",
        },
      }
    `);
  });
});

describe('applySitemapMetadata', () => {
  it('preserves existing values when indexed metadata is undefined', () => {
    const index = new Map([
      ['/news/', { lastmod: undefined, changefreq: undefined, excludeFromSitemap: undefined }]
    ]);

    expect(
      applySitemapMetadata(
        {
          url: 'https://example.com/news/',
          lastmod: '2026-05-01',
          changefreq: ChangeFreqEnum.MONTHLY
        },
        index
      )
    ).toMatchInlineSnapshot(`
      {
        "changefreq": "monthly",
        "lastmod": "2026-05-01",
        "url": "https://example.com/news/",
      }
    `);
  });

  it('adds metadata only for known paths', () => {
    const index = new Map([
      [
        '/news/',
        {
          lastmod: '2026-05-04T12:30:00+03:00',
          changefreq: ChangeFreqEnum.DAILY
        }
      ]
    ]);

    expect(applySitemapMetadata({ url: 'https://kpshelkovo.online/news/' }, index)).toEqual({
      url: 'https://kpshelkovo.online/news/',
      lastmod: '2026-05-04T12:30:00+03:00',
      changefreq: 'daily'
    });
    expect(applySitemapMetadata({ url: 'https://kpshelkovo.online/people/' }, index)).toEqual({
      url: 'https://kpshelkovo.online/people/'
    });
  });
});
