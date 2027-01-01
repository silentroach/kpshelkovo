import { withBase } from '@/lib/site';

import { tariffTldrUrl } from './routes';

export const tariffBreadcrumbs = () =>
  [
    { label: 'Главная', href: withBase('/') },
    { label: 'Тариф 815', href: tariffTldrUrl() }
  ] as const;
