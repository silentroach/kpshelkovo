import { count } from '@shelkovo/format';
import { md } from '@shelkovo/markdown';

import {
  llmsSection,
  markdownLinkItem,
  serializeLlmsDocument,
  serializeMarkdownNodes
} from '@/lib/markdown/llms-document';

import { loadContactsData } from './contacts/load';
import { loadMeetings } from './meetings/load';
import { loadNewsData } from './news/load';
import { loadPeopleDataWithBacklinks } from './people/load';
import { loadPlaces } from './places/load';
import { publicSurfaceRegistry } from './public-surface';
import type { PublicSurfaceId } from './public-surface';
import { loadReviewsData } from './reviews/load';
import { absoluteUrl } from './site';
import { loadStatusData } from './status/load';

export {
  siteApiCatalogPath,
  siteApiCatalogUrl,
  siteLlmsPath,
  siteLlmsUrl,
  siteMarkdownPath,
  siteMarkdownUrl
} from './root-routes';

const registeredSurfaceUrl = (surfaceId: PublicSurfaceId): string => {
  const surface = publicSurfaceRegistry.surfaces.find((item) => item.id === surfaceId);
  if (!surface?.path) {
    throw new Error(`Public surface ${surfaceId} must provide a stable path`);
  }
  return absoluteUrl(surface.path);
};

const sectionLinks = () =>
  md.list([
    markdownLinkItem(
      'Новости',
      registeredSurfaceUrl('news:llms'),
      'публикации, полный архив и связанные мероприятия.'
    ),
    markdownLinkItem(
      'Ход событий',
      registeredSurfaceUrl('stories:index-markdown'),
      'описания сюжетов, краткие сводки и все связанные публикации от новых к старым.'
    ),
    markdownLinkItem(
      'События',
      registeredSurfaceUrl('events:index-markdown'),
      'выбранный месяц и ссылки на дни. Краткий Markdown дня ведёт на полные сведения мероприятий с условиями участия, состоянием и источником.'
    ),
    markdownLinkItem(
      'Статус сервисов',
      registeredSurfaceUrl('status:llms'),
      'опубликованное состояние электричества, воды, интернета и дамбы, история перебоев и окна работ.'
    ),
    markdownLinkItem(
      'Люди',
      registeredSurfaceUrl('people:llms'),
      'профили, публичные контакты и материалы, в которых упоминается человек; HTML-индекса нет.'
    ),
    markdownLinkItem(
      'Вкратце о новом тарифе',
      registeredSurfaceUrl('tariff:overview-markdown'),
      'цитата собственника из чата от 11 августа 2026 года о повышении тарифа и инфраструктуре.'
    ),
    markdownLinkItem(
      'Сравнение тарифов',
      registeredSurfaceUrl('compare:llms'),
      'платежи и условия в поселках относительно Шелково; полный набор данных и подтверждения тарифов.'
    ),
    markdownLinkItem(
      'Регламент и смета',
      registeredSurfaceUrl('reglament:llms'),
      'исходная смета, калькулятор тарифа, услуги, имущество и ресурсы с источниками.'
    ),
    markdownLinkItem(
      'База знаний',
      registeredSurfaceUrl('kb:index-markdown'),
      'тематические документы и их части в Markdown, ссылки на исходные документы.'
    ),
    markdownLinkItem(
      'Карта мест и участков',
      registeredSurfaceUrl('places:index-markdown'),
      'список мест со ссылками на карточки и JSON границ участков. Участок можно найти по полному коду в общем поиске и открыть на карте.'
    ),
    markdownLinkItem(
      'Участки в продаже',
      registeredSurfaceUrl('buy:index'),
      'HTML-каталог предложений во всех частях Шелково. Можно сравнить площадь, полную цену и цену за сотку.'
    ),
    markdownLinkItem(
      'Отзывы',
      registeredSurfaceUrl('reviews:index-markdown'),
      'отзывы собственников и ссылки на полный текст и правила публикации.'
    ),
    markdownLinkItem(
      'Сарафан',
      registeredSurfaceUrl('contacts:index-markdown'),
      'категории и карточки контактов, которыми поделились жители; vCard доступна только там, где опубликована ссылка.'
    ),
    markdownLinkItem(
      'Архив встреч',
      registeredSurfaceUrl('meetings:index-markdown'),
      'все встречи, описания и ссылки на части транскриптов; HTML-индекса нет.'
    ),
    markdownLinkItem(
      'У кого есть',
      registeredSurfaceUrl('inventory:index-markdown'),
      'инвентарь соседей: группы, виды с краткими карточками и отдельные полные предложения с ценой, участком, контактами владельца и фотографиями. Имя владельца ведёт к его инвентарю и общему контакту.'
    )
  ]);

export const build = (): string =>
  serializeLlmsDocument({
    title: 'Шелково Онлайн',
    summary:
      'Сайт жителей КП Шелково: новости, доступность сервисов, документы и сведения о жизни поселка.',
    introduction: [
      md.paragraph(
        'Начните с путеводителя нужного раздела или его Markdown-индекса. Отдельные материалы удобнее читать в Markdown, наборы данных обрабатывать через JSON, а с интерфейсом работать в HTML. Опубликованные данные отражают состояние на момент сборки сайта.'
      )
    ],
    sections: [
      llmsSection('Найти материал', [sectionLinks()]),
      llmsSection('Мероприятия по датам', [
        md.list([
          markdownLinkItem(
            'Календарь событий в браузере',
            registeredSurfaceUrl('events:index'),
            'месячный календарь, краткие списки дней и подробные страницы мероприятий.'
          ),
          markdownLinkItem(
            'Все опубликованные мероприятия в JSON',
            registeredSurfaceUrl('events:data'),
            'для выборки по датам: одна запись на мероприятие, включая многодневные, с точностью времени, состоянием, источником, связями с новостями и доступным ICS.'
          ),
          markdownLinkItem('JSON Schema мероприятий', registeredSurfaceUrl('events:schema'))
        ]),
        md.paragraph(
          'Markdown дня помогает выбрать мероприятие и ведёт на его подробный Markdown с полным описанием, условиями и источником. Адрес мероприятия имеет вид /events/YYYY/MM/slug/ по месяцу начала; его Markdown находится по тому же адресу с index.md. Поле url в JSON ведёт на подробную HTML-страницу. Ссылку на ICS берите из icsUrl; одна дата без часов не имеет ICS.'
        ),
        md.paragraph(
          'Каталог содержит все редакторские записи раздела, а не весь архив Telegram или все мероприятия поблизости. Отмена сохраняется в истории; прошедшая дата не подтверждает проведение. Для многодневных записей through включает последний день; все дни ведут на одно мероприятие.'
        )
      ]),
      llmsSection('Выбрать источник', [
        md.list([
          markdownLinkItem(
            'Инструкция по разделам',
            absoluteUrl('/.well-known/agent-skills/site-sections/SKILL.md'),
            'как выбрать формат, найти полный текст и учесть ограничения источника.'
          ),
          markdownLinkItem(
            'Каталог API сайта',
            registeredSurfaceUrl('root:api-catalog'),
            'ленты данных, схемы, каталоги и текстовые документы всех разделов.'
          ),
          markdownLinkItem(
            'Главная в браузере',
            registeredSurfaceUrl('root:index'),
            'навигация и интерфейс сайта.'
          )
        ])
      ])
    ]
  });

export async function buildHomeMarkdown(): Promise<string> {
  const [contacts, meetings, news, people, places, reviews, status] = await Promise.all([
    loadContactsData(),
    loadMeetings(),
    loadNewsData(),
    loadPeopleDataWithBacklinks(),
    loadPlaces(),
    loadReviewsData(),
    loadStatusData()
  ]);
  const activeStatus = status.active.filter((item) => item.kind === 'incident');

  return serializeMarkdownNodes([
    md.heading(1, 'Шелково Онлайн'),
    md.paragraph(
      'Текстовое представление корневого сайта и его основных разделов для терминалов и автоматического чтения.'
    ),
    md.heading(2, 'Разделы'),
    sectionLinks(),
    md.heading(2, 'Сейчас на сайте'),
    md.list([
      md.listItem(`Новости: ${count(news.articles.length, ['статья', 'статьи', 'статей'])}.`),
      md.listItem(
        `Статус: ${count(status.incidents.length, ['запись', 'записи', 'записей'])}, ${count(activeStatus.length, ['активный инцидент', 'активных инцидента', 'активных инцидентов'])}.`
      ),
      md.listItem(`Карта: ${count(places.length, ['место', 'места', 'мест'])}.`),
      md.listItem(`Отзывы: ${count(reviews.reviews.length, ['отзыв', 'отзыва', 'отзывов'])}.`),
      md.listItem(
        `Сарафан: ${count(contacts.contacts.length, ['контакт', 'контакта', 'контактов'])}.`
      ),
      md.listItem(`Архив встреч: ${count(meetings.length, ['встреча', 'встречи', 'встреч'])}.`),
      md.listItem(`Люди: ${count(people.profiles.length, ['профиль', 'профиля', 'профилей'])}.`)
    ]),
    md.heading(2, 'Обнаружение для агентов'),
    md.list([
      markdownLinkItem('Путеводитель по сайту', registeredSurfaceUrl('root:llms')),
      markdownLinkItem('Каталог API сайта', registeredSurfaceUrl('root:api-catalog')),
      markdownLinkItem('Инструкции для автоматического чтения', registeredSurfaceUrl('root:skills'))
    ])
  ]);
}
