import type { KbPage } from './types';

export const isKbPageSearchable = (page: Pick<KbPage, 'flags'>): boolean =>
  !page.flags.includes('noindex') && !page.flags.includes('exclude-from-site-search');
