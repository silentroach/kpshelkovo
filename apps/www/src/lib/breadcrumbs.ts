import { withBase } from './site';

export interface BreadcrumbItem {
  readonly label: string;
  readonly href?: string;
}

const HOME_BREADCRUMB: BreadcrumbItem = {
  label: 'Главная',
  href: withBase('/')
};

export const withHomeBreadcrumbs = (
  items: readonly BreadcrumbItem[]
): readonly BreadcrumbItem[] => [HOME_BREADCRUMB, ...items];
