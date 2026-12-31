import { parseMarkdownFragment } from '@shelkovo/markdown';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createSiteMentionRegistry } from '@/lib/mentions';

import { RawPersonProfileSchema } from '../raw-schema';
import type { PersonPhoto } from '../types';

let mapRawPersonProfile: typeof import('../mapper').mapRawPersonProfile;
let buildPersonMarkdown: typeof import('../view').buildPersonMarkdown;
let buildPeoplePublicPayload: typeof import('../public-dto').buildPeoplePublicPayload;
let personProfilePageSchema: typeof import('../seo').personProfilePageSchema;
let schema: typeof import('../discovery').schema;
let openapi: typeof import('../discovery').openapi;

beforeAll(async () => {
  Object.assign(import.meta.env, { SITE: 'https://example.com', BASE_URL: '/' });
  ({ mapRawPersonProfile } = await import('../mapper'));
  ({ buildPersonMarkdown } = await import('../view'));
  ({ buildPeoplePublicPayload } = await import('../public-dto'));
  ({ personProfilePageSchema } = await import('../seo'));
  ({ schema, openapi } = await import('../discovery'));
});

const portrait: PersonPhoto = {
  src: 'https://media.kpshelkovo.online/people/test-person.jpeg',
  width: 449,
  height: 600
};
const source = { label: 'Источник фотографии', url: 'https://example.org/team/' };
const rawProfile = {
  name: 'Имя Фамилия',
  position: 'Управляющий',
  company: 'Организация профиля',
  contacts: [{ type: 'phone', value: '+7 900 000-00-00' }]
};

describe('people photos', () => {
  it.each([
    { label: 'with attribution', photo: { ...portrait, source } },
    { label: 'without attribution', photo: portrait },
    { label: 'without a photo', photo: undefined }
  ])('preserves the portrait across public representations $label', ({ photo }) => {
    const profile = mapRawPersonProfile(
      {
        id: 'test-person',
        data: RawPersonProfileSchema.parse({ ...rawProfile, photo }),
        body: 'Описание человека.'
      },
      createSiteMentionRegistry([])
    );
    expect(profile.photo).toEqual(photo);

    const payload = JSON.parse(JSON.stringify(buildPeoplePublicPayload({ profiles: [profile] })));
    expect(z.fromJSONSchema(schema('https://example.com')).safeParse(payload).success).toBe(true);
    expect(payload.profiles[0].photo).toEqual(photo);
    if (!photo) {
      expect(payload.profiles[0]).not.toHaveProperty('photo');
    } else if (!photo.source) {
      expect(payload.profiles[0].photo).not.toHaveProperty('source');
    }
    expect(payload.profiles[0].body_markdown).toBe(profile.body);

    const blocks = parseMarkdownFragment(buildPersonMarkdown(profile));
    const imageBlock = blocks.findIndex(
      (block) =>
        block.type === 'paragraph' && block.children.some((child) => child.type === 'image')
    );
    if (photo) {
      expect(imageBlock).toBe(2);
      expect(blocks[imageBlock]).toMatchObject({
        children: [{ type: 'image', url: photo.src, alt: profile.name }]
      });
      if (photo.source) {
        expect(blocks[imageBlock + 1]).toMatchObject({
          children: [
            { type: 'text' },
            { type: 'link', url: photo.source.url, children: [{ value: photo.source.label }] }
          ]
        });
      }
      expect(blocks[imageBlock + (photo.source ? 2 : 1)]?.type).toBe('heading');
    } else {
      expect(imageBlock).toBe(-1);
    }

    const entities = JSON.parse(
      JSON.stringify(
        personProfilePageSchema({
          name: profile.name,
          description: 'Описание человека.',
          url: profile.url,
          contacts: profile.contacts,
          photo: profile.photo
        })
      )
    );
    const nodes = z
      .array(
        z.looseObject({
          '@context': z.never().optional(),
          '@type': z.string(),
          '@id': z.string(),
          image: z.strictObject({ '@id': z.url() }).optional(),
          telephone: z.string().optional()
        })
      )
      .parse(entities);
    const person = nodes.find((entity) => entity['@type'] === 'Person');
    expect(entities[0]).toMatchObject({
      '@type': 'ProfilePage',
      mainEntity: { '@id': person?.['@id'] }
    });
    expect(person?.telephone).toBe(profile.contacts[0]?.value);
    const portraits = nodes.filter((entity) => entity['@type'] === 'ImageObject');
    if (photo) {
      const image = { '@id': 'https://example.com/people/test-person/#primaryimage' };
      expect(person?.image).toEqual(image);
      expect(entities[0].primaryImageOfPage).toEqual(image);
      expect(portraits).toMatchObject([
        {
          ...image,
          url: photo.src,
          contentUrl: photo.src,
          width: photo.width,
          height: photo.height
        }
      ]);
    } else {
      expect(person).not.toHaveProperty('image');
      expect(entities[0]).not.toHaveProperty('primaryImageOfPage');
      expect(portraits).toHaveLength(0);
    }
  });

  it('describes optional photos and sources in JSON Schema and OpenAPI', () => {
    const definitions = z.object({
      $defs: z.object({
        photo: z.object({
          required: z.array(z.string()),
          properties: z.object({ source: z.object({ required: z.array(z.string()) }) })
        }),
        profile: z.object({ required: z.array(z.string()) })
      })
    });
    const json = definitions.parse(schema('https://example.com'));
    const api = z
      .object({ components: z.object({ schemas: z.object({ PeoplePayload: definitions }) }) })
      .parse(openapi('https://example.com'));
    expect(api.components.schemas.PeoplePayload).toEqual(json);
    expect(json.$defs.photo).toMatchInlineSnapshot(`
      {
        "properties": {
          "source": {
            "required": [
              "label",
              "url",
            ],
          },
        },
        "required": [
          "src",
          "width",
          "height",
        ],
      }
    `);
    expect(json.$defs.profile.required).not.toContain('photo');
  });

  it.each([
    'https://media.kpshelkovo.online/people/another-person.jpeg',
    'https://media.kpshelkovo.online/news/2026/09/example/portrait.jpeg'
  ])('rejects a valid media URL that is not this profile’s portrait: %s', (src) => {
    const data = RawPersonProfileSchema.parse({
      ...rawProfile,
      photo: { ...portrait, src }
    });

    expect(() => mapRawPersonProfile({ id: 'test-person', data }, createSiteMentionRegistry([])))
      .toThrowErrorMatchingInlineSnapshot(`
      [ZodError: [
        {
          "code": "invalid_value",
          "values": [
            "https://media.kpshelkovo.online/people/test-person.jpeg"
          ],
          "path": [],
          "message": "people profile \\"test-person\\" photo.src must use its canonical portrait URL"
        }
      ]]
    `);
  });

  it.each([
    { src: 'not-a-url' },
    { src: 'https://example.org/portrait.jpeg' },
    { src: portrait.src.replace('https:', 'http:') },
    { src: `${portrait.src}?version=2` },
    { src: `${portrait.src}#portrait` },
    { width: 0 },
    { height: 1.5 },
    { source: { label: 'Источник' } },
    { source: { url: source.url } },
    { source: { label: ' ', url: source.url } },
    { source: { label: source.label, url: 'javascript:alert(1)' } }
  ])('rejects invalid photo data %j', (invalid) => {
    expect(
      RawPersonProfileSchema.safeParse({
        ...rawProfile,
        photo: { ...portrait, ...invalid }
      }).success
    ).toBe(false);
  });
});
