import type { BuySummary } from '@/components/buy/data/types';
import { numberLabel } from '@/components/buy/format';
import { withHomeSchemaBreadcrumbs } from '@/lib/breadcrumbs';
import { breadcrumbListSchema } from '@/lib/json-ld';
import { offerPath } from '@/lib/parcels/offer-path';
import { areaCatalogs, buyPath } from '@/lib/parcels/public-surface';
import type { Place } from '@/lib/places/types';
import { absoluteUrl } from '@/lib/site';

import { offerSchema } from './catalog-seo';
import { parcelDescription } from './parcel-description';

export const previewWidth = 1200;
export const previewHeight = 630;

export function offerPage(row: BuySummary, places: ReadonlyMap<string, Pick<Place, 'name'>>) {
  const { code } = row.parcel;
  const canonical = offerPath(code);
  const catalog = areaCatalogs.find(({ path }) => canonical.startsWith(path));
  if (!catalog) {
    throw new Error(`Invalid offer page: ${code}`);
  }
  const number = numberLabel(row);
  const label = `Участок ${number}`;
  const offer = offerSchema(row);
  const { name } = offer;
  const crumbs = [
    { name: 'Участки в продаже', url: buyPath },
    { name: catalog.name, url: catalog.path },
    { name: label, url: canonical }
  ];
  const description = parcelDescription(row, places, row.offer);
  const image = `${canonical}og.png`;
  const schema = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name,
      description,
      url: absoluteUrl(canonical),
      inLanguage: 'ru-RU',
      image: absoluteUrl(image),
      mainEntity: offer
    },
    breadcrumbListSchema(withHomeSchemaBreadcrumbs(crumbs))
  ];
  return {
    crumbs,
    meta: {
      canonical,
      title: `${name} — Шелково Онлайн`,
      description,
      markdownAlternate: false as const,
      schema,
      image,
      imageAlt: `Схема участка ${number} в ${catalog.name}`,
      imageWidth: previewWidth,
      imageHeight: previewHeight
    }
  };
}
