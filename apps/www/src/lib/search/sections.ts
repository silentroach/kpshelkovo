import type { SearchSection } from './types';

export const SEARCH_SECTIONS = {
  buy: {
    id: 'buy',
    label: 'Каталог'
  },
  events: {
    id: 'events',
    label: 'События'
  },
  news: {
    id: 'news',
    label: 'Новости'
  },
  stories: {
    id: 'stories',
    label: 'Ход событий'
  },
  status: {
    id: 'status',
    label: 'Статус'
  },
  places: {
    id: 'places',
    label: 'Карта'
  },
  knowledgeBase: {
    id: 'knowledge-base',
    label: 'База знаний'
  },
  meetings: {
    id: 'meetings',
    label: 'Встречи'
  },
  people: {
    id: 'people',
    label: 'Люди'
  },
  reviews: {
    id: 'reviews',
    label: 'Отзывы'
  },
  sarafan: {
    id: 'sarafan',
    label: 'Сарафан'
  },
  inventory: {
    id: 'inventory',
    label: 'У кого есть'
  },
  tariff: {
    id: 'tariff',
    label: 'Тариф 815'
  },
  compare: {
    id: 'compare',
    label: 'Сравнение поселков'
  },
  regulation: {
    id: 'regulation',
    label: 'Регламент'
  }
} as const satisfies Readonly<Record<string, SearchSection>>;
