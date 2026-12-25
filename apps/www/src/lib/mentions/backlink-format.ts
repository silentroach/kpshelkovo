import { formatDate } from '@shelkovo/format';

import { formatStatusDate } from '@/lib/status/view';

import type { SiteBacklinkKind, SiteMentionRef, SiteMentionSection } from './types';

export const BACKLINK_SECTION_LABELS = {
  news: 'Новости',
  events: 'События',
  status: 'Статус',
  reviews: 'Отзывы',
  places: 'Карта',
  people: 'Люди',
  contacts: 'Сарафан',
  kb: 'База знаний'
} as const satisfies Readonly<Record<SiteMentionSection, string>>;

export const BACKLINK_KIND_LABELS = {
  article: 'Новость',
  event: 'Мероприятие',
  incident: 'Инцидент',
  maintenance: 'Плановые работы',
  review: 'Отзыв',
  place: 'Место',
  person: 'Профиль',
  contact: 'Контакт',
  guide: 'Статья базы знаний'
} as const satisfies Readonly<Record<SiteBacklinkKind, string>>;

export const formatBacklinkDate = ({
  section,
  mentionedAt
}: SiteMentionRef): string | undefined => {
  if (!mentionedAt) {
    return undefined;
  }

  return section === 'status' ? formatStatusDate(mentionedAt) : formatDate(mentionedAt);
};
