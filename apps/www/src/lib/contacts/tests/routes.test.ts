import { describe, expect, it } from 'vitest';

import {
  contactCanonical,
  contactCategoryMarkdownPattern,
  contactCategoryMarkdownUrl,
  contactCategoryPattern,
  contactCategoryUrl,
  contactMarkdownPattern,
  contactMarkdownUrl,
  contactPattern,
  contactVcfPattern,
  contactVcfUrl,
  contactsMarkdownUrl,
  contactsUrl,
  contactUrl
} from '../routes';

describe('contact routes', () => {
  it('builds stable index, category and detail URLs', () => {
    const contact = { category: 'interior-design', slug: 'designer' };

    expect(contactsUrl()).toBe('/sarafan/');
    expect(contactsMarkdownUrl()).toBe('/sarafan/index.md');
    expect(contactCategoryUrl(contact)).toBe('/sarafan/interior-design/');
    expect(contactCategoryMarkdownUrl(contact)).toBe('/sarafan/interior-design/index.md');
    expect(contactUrl(contact)).toBe('/sarafan/interior-design/designer/');
    expect(contactMarkdownUrl(contact)).toBe('/sarafan/interior-design/designer/index.md');
    expect(contactVcfUrl(contact)).toBe('/sarafan/interior-design/designer/contact.vcf');
    expect(contactCanonical(contact)).toBe(
      'https://kpshelkovo.online/sarafan/interior-design/designer/'
    );
  });

  it('rejects malformed slugs before building public URLs', () => {
    expect(() => contactUrl({ category: 'fence', slug: 'Bad Slug' })).toThrow(/contact slug/u);
    expect(() => contactCategoryUrl({ category: 'unknown' })).toThrow(/contact category/u);
  });

  it('exposes route patterns for public surface registration', () => {
    expect(contactCategoryPattern()).toBe('/sarafan/:category/');
    expect(contactCategoryMarkdownPattern()).toBe('/sarafan/:category/index.md');
    expect(contactPattern()).toBe('/sarafan/:category/:slug/');
    expect(contactMarkdownPattern()).toBe('/sarafan/:category/:slug/index.md');
    expect(contactVcfPattern()).toBe('/sarafan/:category/:slug/contact.vcf');
  });
});
