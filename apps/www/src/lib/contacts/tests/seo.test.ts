import { beforeAll, describe, expect, expectTypeOf, it } from 'vitest';

import type { PageLink } from '@/lib/json-ld-types';

import type { Contact } from '../types';

let contactPageSchema: typeof import('../seo').contactPageSchema;

beforeAll(async () => {
  Object.assign(import.meta.env, {
    SITE: 'https://example.com',
    BASE_URL: '/'
  });

  ({ contactPageSchema } = await import('../seo'));
});

const contact = {
  slug: 'ivan-petrov-fence',
  title: 'Иван Петров',
  category: 'fence',
  updatedAt: new Date('2026-07-06T00:00:00.000Z'),
  updatedIso: '2026-07-06',
  summary: 'Установка заборов.',
  contacts: {
    phone: '8 (900) 000-00-00',
    telegram: 'https://t.me/example'
  },
  reviews: [],
  url: '/sarafan/fence/ivan-petrov-fence/',
  markdownUrl: '/sarafan/fence/ivan-petrov-fence/index.md',
  canonical: 'https://example.com/sarafan/fence/ivan-petrov-fence/',
  body: 'Работает с заборами и воротами.',
  mentions: []
} satisfies Contact;

describe('contactPageSchema', () => {
  it('links the page and its breadcrumb in both directions', () => {
    const [page, , crumbs] = contactPageSchema({
      contact,
      description: contact.summary,
      breadcrumbs: [{ name: contact.title, url: contact.url }]
    });
    expect(page?.breadcrumb).toEqual({ '@id': `${contact.canonical}#breadcrumb` });
    expect(crumbs?.itemListElement).toMatchObject([{ item: { '@id': contact.canonical } }]);
  });

  it('publishes a ContactPage with a ContactPoint without ratings or review claims', () => {
    const schema = contactPageSchema({
      contact,
      description: 'Контакт из раздела «Сарафан»: Забор.',
      breadcrumbs: []
    });

    expect(schema).toMatchInlineSnapshot(`
      [
        {
          "@context": "https://schema.org",
          "@id": "https://example.com/sarafan/fence/ivan-petrov-fence/",
          "@type": "ContactPage",
          "about": {
            "@id": "https://example.com/sarafan/fence/ivan-petrov-fence/#contact",
          },
          "dateModified": "2026-07-06",
          "description": "Контакт из раздела «Сарафан»: Забор.",
          "inLanguage": "ru-RU",
          "isPartOf": {
            "@id": "https://example.com/#/schema.org/WebSite",
          },
          "mainEntity": {
            "@id": "https://example.com/sarafan/fence/ivan-petrov-fence/#contact",
          },
          "name": "Иван Петров",
          "potentialAction": [
            {
              "@type": "ReadAction",
              "target": [
                "https://example.com/sarafan/fence/ivan-petrov-fence/",
              ],
            },
          ],
          "url": "https://example.com/sarafan/fence/ivan-petrov-fence/",
        },
        {
          "@context": "https://schema.org",
          "@id": "https://example.com/sarafan/fence/ivan-petrov-fence/#contact",
          "@type": "ContactPoint",
          "areaServed": {
            "@type": "Place",
            "name": "Шелково",
          },
          "availableLanguage": "ru-RU",
          "contactType": "Забор",
          "description": "Установка заборов.",
          "email": undefined,
          "name": "Иван Петров",
          "sameAs": [
            "https://t.me/example",
          ],
          "telephone": "+79000000000",
          "url": "https://example.com/sarafan/fence/ivan-petrov-fence/",
        },
      ]
    `);
    expect(JSON.stringify(schema)).not.toMatch(/Review|Rating|AggregateRating/u);
  });
});

describe('contact lists', () => {
  it('keeps URLs required for contact list entries', () => {
    expectTypeOf<PageLink>().toEqualTypeOf<{
      readonly name: string;
      readonly url: string;
    }>();
  });
});
