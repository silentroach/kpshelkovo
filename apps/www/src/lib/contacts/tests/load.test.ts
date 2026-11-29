import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSiteMentionRegistry } from '@/lib/mentions';
import { createPersonMentionTarget } from '@/lib/people/mentions';

import type { ContactEntry } from '../load';

const mocks = vi.hoisted(() => ({
  renderMarkdown: vi.fn()
}));

vi.mock('@/lib/markdown/render', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/markdown/render')>();

  return {
    ...actual,
    renderMarkdown: mocks.renderMarkdown
  };
});

let buildContactsDataset: typeof import('../load').buildContactsDataset;

beforeAll(async () => {
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ buildContactsDataset } = await import('../load'));
});

beforeEach(() => {
  mocks.renderMarkdown.mockClear();
});

const entry = (input: {
  readonly id: string;
  readonly body?: string;
  readonly data?: Partial<ContactEntry['data']>;
}): ContactEntry => ({
  id: input.id,
  body: input.body ?? 'Работает с заборами и воротами.',
  data: {
    title: 'Иван Петров',
    slug: input.id.split('/').pop() ?? input.id,
    category: 'fence',
    updated_at: '2026-07-06',
    summary: 'Услуги по установке заборов.',
    contacts: {
      phone: '+7 900 000-00-00'
    },
    ...input.data
  }
});

describe('buildContactsDataset', () => {
  it('accepts an empty launch dataset', () => {
    const data = buildContactsDataset([]);

    expect(data.contacts).toEqual([]);
    expect(data.byRoute.size).toBe(0);
    expect(data.categories).toEqual([]);
  });

  it('maps raw contacts to readonly camelCase domain contacts sorted by title', () => {
    const data = buildContactsDataset([
      entry({ id: 'fence/second-fence', data: { title: 'Яков' } }),
      entry({
        id: 'fence/first-fence',
        body: 'Перед началом работ стоит согласовать сроки с @kschemelinin.',
        data: {
          title: 'Анна',
          seo: {
            description: 'Контакт по заборам для жителей Шелково.'
          },
          search_aliases: ['где заказать забор']
        }
      })
    ]);

    expect(data.contacts.map((item) => item.slug)).toEqual(['first-fence', 'second-fence']);
    expect(data.byRoute.get('fence/first-fence')).toMatchObject({
      canonical: 'https://kpshelkovo.online/sarafan/fence/first-fence/',
      markdownUrl: '/sarafan/fence/first-fence/index.md',
      url: '/sarafan/fence/first-fence/',
      title: 'Анна',
      searchAliases: ['где заказать забор']
    });
    expect(data.categories).toMatchObject([
      {
        category: 'fence',
        markdownUrl: '/sarafan/fence/index.md',
        url: '/sarafan/fence/'
      }
    ]);
  });

  it('orders populated categories by resident tasks regardless of input order', () => {
    const entries = [
      entry({ id: 'fence/fence', data: { category: 'fence' } }),
      entry({ id: 'interior-design/designer', data: { category: 'interior-design' } }),
      entry({ id: 'services/services', data: { category: 'services' } }),
      entry({ id: 'plumbing/septic', data: { category: 'plumbing' } }),
      entry({
        id: 'education/education',
        data: { category: 'education' }
      }),
      entry({ id: 'garden/garden', data: { category: 'garden' } }),
      entry({
        id: 'waste-removal/waste-removal',
        data: { category: 'waste-removal' }
      }),
      entry({
        id: 'construction/construction',
        data: { category: 'construction' }
      }),
      entry({ id: 'furniture/furniture', data: { category: 'furniture' } }),
      entry({ id: 'food/food', data: { category: 'food' } }),
      entry({ id: 'houses/builder', data: { category: 'houses' } }),
      entry({
        id: 'electricity/electricity',
        data: { category: 'electricity' }
      })
    ];

    const categories = buildContactsDataset(entries).categories.map((item) => item.category);
    expect(categories).toMatchInlineSnapshot(`
      [
        "houses",
        "plumbing",
        "construction",
        "interior-design",
        "electricity",
        "fence",
        "furniture",
        "garden",
        "waste-removal",
        "food",
        "education",
        "services",
      ]
    `);
    const partial = buildContactsDataset(
      entries.filter(({ data }) => data.category !== 'furniture')
    );
    expect(partial.categories.map((item) => item.category)).toEqual(
      categories.filter((category) => category !== 'furniture')
    );
  });

  it('gives blank-body contacts reachable detail URLs', () => {
    const data = buildContactsDataset([entry({ id: 'fence/blank-body', body: '' })]);
    const contact = data.byRoute.get('fence/blank-body');

    expect({
      body: contact?.body,
      canonical: contact?.canonical,
      markdownUrl: contact?.markdownUrl,
      url: contact?.url
    }).toMatchInlineSnapshot(`
      {
        "body": "",
        "canonical": "https://kpshelkovo.online/sarafan/fence/blank-body/",
        "markdownUrl": "/sarafan/fence/blank-body/index.md",
        "url": "/sarafan/fence/blank-body/",
      }
    `);
  });

  it('preprocesses body mentions with the app-level registry when provided', () => {
    const registry = createSiteMentionRegistry([
      createPersonMentionTarget('kschemelinin', 'Кирилл Щемелинин')
    ]);
    const data = buildContactsDataset(
      [
        entry({
          id: 'fence/with-mention',
          body: 'Работал у @kschemelinin на участке.'
        })
      ],
      { mentionRegistry: registry }
    );

    expect(data.contacts[0]).toMatchObject({
      body: 'Работал у [Кирилл Щемелинин](/people/kschemelinin/) на участке.',
      mentions: [expect.objectContaining({ slug: 'kschemelinin' })]
    });
  });

  it('keeps review markdown out of the HTML presentation boundary', () => {
    const data = buildContactsDataset([
      entry({
        id: 'fence/with-review',
        data: {
          reviews: [
            {
              sentiment: 'positive',
              summary: 'Помог с **электричеством**.',
              published_at: '2026-04-07',
              url: 'https://t.me/example/1'
            }
          ]
        }
      })
    ]);

    expect(data.contacts[0]?.reviews).toMatchInlineSnapshot(`
      [
        {
          "anchorId": "contact-review-e04fdc091950367e",
          "publishedAt": 2026-04-07T00:00:00.000Z,
          "publishedIso": "2026-04-07",
          "sentiment": "positive",
          "sourceLabel": undefined,
          "summary": "Помог с **электричеством**.",
          "url": "https://t.me/example/1",
        },
      ]
    `);
    expect(mocks.renderMarkdown).not.toHaveBeenCalled();
  });

  it('keeps source-derived review anchors through edits, reordering and new reviews', () => {
    const first = {
      sentiment: 'positive' as const,
      summary: 'Сделал лестницу.',
      published_at: '2026-04-07',
      url: 'https://t.me/example/1'
    };
    const second = { ...first, url: 'https://t.me/example/2' };
    const anchors = (reviews: NonNullable<ContactEntry['data']['reviews']>) =>
      buildContactsDataset([
        entry({ id: 'fence/with-reviews', data: { reviews } })
      ]).contacts[0]!.reviews.map(({ url, anchorId }) => ({ url, anchorId }));
    const before = anchors([first, second]);
    const after = anchors([
      { ...first, url: 'https://t.me/example/3', published_at: '2026-10-01' },
      second,
      { ...first, summary: 'Лестницу сделали аккуратно.', source_label: 'чат Гринвуда' }
    ]);

    expect(before[0]?.anchorId).toBe('contact-review-e04fdc091950367e');
    expect(new Set(before.map(({ anchorId }) => anchorId)).size).toBe(2);
    expect(after.slice(1)).toEqual([...before].reverse());
  });

  it('maps an editorial source label without inventing one for other reviews', () => {
    const reviews = buildContactsDataset([
      entry({
        id: 'fence/sources',
        data: {
          reviews: [
            {
              sentiment: 'positive',
              summary: 'Помог с ремонтом.',
              published_at: '2026-04-07',
              url: 'https://t.me/example/1',
              source_label: 'чат Гринвуда'
            },
            {
              sentiment: 'neutral',
              summary: 'Работу завершил.',
              published_at: '2026-04-07',
              url: 'https://t.me/example/2'
            }
          ]
        }
      })
    ]).contacts[0]?.reviews;

    expect(reviews?.map(({ sourceLabel, url }) => ({ sourceLabel, url }))).toMatchInlineSnapshot(`
        [
          {
            "sourceLabel": "чат Гринвуда",
            "url": "https://t.me/example/1",
          },
          {
            "sourceLabel": undefined,
            "url": "https://t.me/example/2",
          },
        ]
      `);
  });

  it('sorts reviews newest first, preserving ties and source order', () => {
    const input = entry({
      id: 'fence/with-reviews',
      data: {
        reviews: (
          [
            { sentiment: 'positive', published_at: '2026-04-07' },
            { sentiment: 'neutral', published_at: '2026-09-11' },
            { sentiment: 'negative', published_at: '2025-12-31' },
            { sentiment: 'positive', published_at: '2026-09-11' }
          ] as const
        ).map((review, index) => ({
          sentiment: review.sentiment,
          published_at: review.published_at,
          summary: 'Опыт работы с мастером.',
          url: `https://t.me/example/${index + 1}`
        }))
      }
    });
    const data = buildContactsDataset([input]);

    expect({
      sorted: data.contacts[0]?.reviews.map(({ url }) => url),
      source: input.data.reviews?.map(({ url }) => url)
    }).toMatchInlineSnapshot(`
      {
        "sorted": [
          "https://t.me/example/2",
          "https://t.me/example/4",
          "https://t.me/example/1",
          "https://t.me/example/3",
        ],
        "source": [
          "https://t.me/example/1",
          "https://t.me/example/2",
          "https://t.me/example/3",
          "https://t.me/example/4",
        ],
      }
    `);
  });

  it('maps enabled vCard options and ignores disabled ones', () => {
    const data = buildContactsDataset([
      entry({
        id: 'fence/with-vcard',
        data: {
          vcf: {
            enable: true,
            kind: 'person',
            name: { family: 'Петров', given: 'Иван' },
            note: 'Устанавливает заборы.'
          }
        }
      }),
      entry({
        id: 'fence/without-vcard',
        data: { vcf: { enable: false } }
      })
    ]);

    expect(data.byRoute.get('fence/with-vcard')?.vcf).toMatchInlineSnapshot(`
      {
        "address": undefined,
        "downloadUrl": "/sarafan/fence/with-vcard/contact.vcf",
        "email": undefined,
        "filename": "with-vcard.vcf",
        "fullName": undefined,
        "jobTitle": undefined,
        "kind": "person",
        "name": {
          "family": "Петров",
          "given": "Иван",
        },
        "note": "Устанавливает заборы.",
        "organization": undefined,
        "phone": undefined,
        "role": undefined,
        "telegram": undefined,
        "website": undefined,
        "whatsapp": undefined,
      }
    `);
    expect(data.byRoute.get('fence/without-vcard')?.vcf).toBeUndefined();
  });

  it('fails when entry id does not match frontmatter slug', () => {
    expect(() =>
      buildContactsDataset([entry({ id: 'fence/wrong-id', data: { slug: 'real-slug' } })])
    ).toThrow('contact "fence/wrong-id" id must equal category and slug "fence/real-slug"');
  });

  it('fails on duplicate routes', () => {
    expect(() =>
      buildContactsDataset([
        entry({ id: 'fence/same-slug' }),
        entry({ id: 'fence/same-slug', data: { title: 'Другой контакт' } })
      ])
    ).toThrow('duplicate contact route "fence/same-slug"');
  });
});
