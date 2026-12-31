import { buildImageObject } from '@jdevalk/seo-graph-core';
import type { SchemaDoc } from '@shelkovo/seo';

import { ids, pageSchema } from '@/lib/json-ld';
import type { PageInput } from '@/lib/json-ld-types';

import { absoluteUrl } from '../site';
import type { PersonContact, PersonPhoto } from './types';

interface PersonProfilePageInput extends PageInput {
  readonly company?: string;
  readonly position?: string;
  readonly photo?: PersonPhoto;
  readonly contacts: readonly PersonContact[];
}

export const personProfilePageSchema = (input: PersonProfilePageInput): readonly SchemaDoc[] => {
  const { photo } = input;
  const url = absoluteUrl(input.url);
  const portrait = photo
    ? buildImageObject(
        { pageUrl: url, url: photo.src, width: photo.width, height: photo.height },
        ids
      )
    : undefined;
  const image = portrait ? { '@id': portrait['@id'] } : undefined;
  const telephones = input.contacts
    .filter((contact) => contact.type === 'phone')
    .map((contact) => contact.value);
  const sameAs = input.contacts
    .filter((contact) => contact.type === 'telegram')
    .map((contact) => absoluteUrl(contact.href));

  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${url}#person`,
    name: input.name,
    description: input.description,
    url,
    mainEntityOfPage: url,
    image,
    jobTitle: input.position || undefined,
    worksFor: input.company
      ? {
          '@type': 'Organization',
          name: input.company
        }
      : undefined,
    telephone:
      telephones.length === 1 ? telephones[0] : telephones.length > 1 ? telephones : undefined,
    sameAs: sameAs.length > 0 ? sameAs : undefined
  };
  const docs = pageSchema('ProfilePage', input, { primaryImageOfPage: image }, person);
  return portrait ? [...docs, { '@context': 'https://schema.org', ...portrait }] : docs;
};
