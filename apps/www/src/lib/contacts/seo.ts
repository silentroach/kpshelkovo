import type { SchemaDoc } from '@shelkovo/seo';

import { normalizeContactPhone } from '@/lib/contact-methods/phone';
import { pageSchema } from '@/lib/json-ld';
import type { BreadcrumbLink } from '@/lib/json-ld-types';
import { absoluteUrl } from '@/lib/site';

import type { Contact } from './types';
import { formatContactCategory } from './view';

const CONTEXT = 'https://schema.org';
const LANG = 'ru-RU';

interface ContactPageInput {
  readonly contact: Contact;
  readonly description: string;
  readonly breadcrumbs?: readonly BreadcrumbLink[];
}

const externalContactUrls = (contact: Contact): readonly string[] =>
  [contact.contacts.telegram, contact.contacts.whatsapp, contact.contacts.website].filter(
    (url): url is string => Boolean(url)
  );

const contactPointSchema = (contact: Contact, url: string) => {
  const sameAs = externalContactUrls(contact);

  return {
    '@context': CONTEXT,
    '@type': 'ContactPoint',
    '@id': `${url}#contact`,
    name: contact.title,
    description: contact.summary,
    contactType: formatContactCategory(contact.category),
    areaServed: {
      '@type': 'Place',
      name: 'Шелково'
    },
    availableLanguage: LANG,
    url,
    telephone: contact.contacts.phone ? normalizeContactPhone(contact.contacts.phone) : undefined,
    email: contact.contacts.email || undefined,
    sameAs: sameAs.length ? sameAs : undefined
  };
};

export const contactPageSchema = (input: ContactPageInput): readonly SchemaDoc[] => {
  const { contact } = input;
  const url = absoluteUrl(contact.url);
  const contactPoint = contactPointSchema(contact, url);
  return pageSchema(
    'WebPage',
    { name: contact.title, description: input.description, url, breadcrumbs: input.breadcrumbs },
    {
      '@type': 'ContactPage',
      about: { '@id': contactPoint['@id'] },
      dateModified: contact.updatedIso
    },
    contactPoint
  );
};
