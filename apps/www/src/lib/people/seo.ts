import type { SchemaDoc } from '@shelkovo/seo';

import { pageSchema } from '@/lib/json-ld';
import type { PageInput } from '@/lib/json-ld-types';

import { absoluteUrl } from '../site';
import type { PersonContact } from './types';

interface PersonProfilePageInput extends PageInput {
  readonly company?: string;
  readonly position?: string;
  readonly image?: string;
  readonly contacts: readonly PersonContact[];
}

const personEntity = (input: PersonProfilePageInput) => {
  const url = absoluteUrl(input.url);
  const telephones = input.contacts
    .filter((contact) => contact.type === 'phone')
    .map((contact) => contact.value);
  const sameAs = input.contacts
    .filter((contact) => contact.type === 'telegram')
    .map((contact) => absoluteUrl(contact.href));

  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${url}#person`,
    name: input.name,
    description: input.description,
    url,
    mainEntityOfPage: url,
    image: input.image,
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
};

export const personProfilePageSchema = (input: PersonProfilePageInput): readonly SchemaDoc[] =>
  pageSchema('ProfilePage', input, {}, personEntity(input));
