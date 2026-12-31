export const siteNavigationLabel = 'Главное меню';

export const siteNavigation = [
  { kind: 'link', name: 'Новости', href: '/news/' },
  {
    kind: 'group',
    name: 'Тариф 815',
    id: 'site-header-tariff-menu',
    links: [
      { name: 'Вкратце', href: '/815/tldr/' },
      { name: 'Сравнение тарифов', href: '/815/compare/' },
      { name: 'Регламент', href: '/815/regulation/' }
    ]
  },
  {
    kind: 'group',
    name: 'Справочник',
    id: 'site-header-directory-menu',
    links: [
      { name: 'Карта', href: '/map/' },
      { name: 'Участки в продаже', href: '/buy/' },
      { name: 'База знаний', href: '/kb/' },
      { name: 'Сарафан', href: '/sarafan/' },
      { name: 'У кого есть', href: '/ukogo/' }
    ]
  },
  { kind: 'link', name: 'Отзывы', href: '/reviews/' },
  { kind: 'status', name: 'Статус', href: '/status/' }
] as const;
