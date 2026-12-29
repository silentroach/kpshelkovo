import { formatPercentage, pluralize } from '@shelkovo/format';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { visibleWhitespace } from '@/lib/test/visible-whitespace';

import { RATING_METHODOLOGY } from './rating';
import { mapRawSettlement } from './settlement/mapper';
import type { RawSettlement } from './settlement/schema';

const toDomain = (item: RawSettlement) => mapRawSettlement(item);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

vi.mock('./data', () => ({
  loadAllData: async () => {
    const settlements = [
      {
        name: 'КП Шелково',
        short_name: 'Шелково',
        slug: 'shelkovo',
        is_baseline: true,
        location: {
          lat: 55.7,
          lng: 37,
          district: 'Истринский район'
        },
        tariff: {
          date: '2026-05-01',
          value: 100,
          unit: 'rub_per_sotka',
          period: 'month'
        },
        website: 'https://example.com/shelkovo',
        infrastructure: {},
        common_spaces: {},
        service_model: {},
        sources: [
          {
            title: 'Источник',
            url: 'https://example.com/shelkovo/source',
            type: 'official',
            date_checked: '2026-05-01',
            comment: ''
          }
        ]
      },
      {
        name: 'КП Тестовый',
        short_name: 'Тестовый',
        slug: 'test',
        is_baseline: false,
        location: {
          lat: 55.8,
          lng: 37.1,
          district: 'Истринский район'
        },
        tariff: {
          date: '2026-05-01',
          value: 90,
          unit: 'rub_per_sotka',
          period: 'month'
        },
        website: 'https://example.com/test',
        infrastructure: {},
        common_spaces: {},
        service_model: {},
        sources: [
          {
            title: 'Источник',
            url: 'https://example.com/test/source',
            type: 'official',
            date_checked: '2026-05-01',
            comment: ''
          }
        ]
      }
    ].map((item) => toDomain(item as RawSettlement));

    return {
      settlements,
      baseline: settlements[0],
      stats: {
        totalSettlements: 2,
        cheaperCount: 1,
        moreExpensiveCount: 0
      },
      ratings: new Map([
        ['shelkovo', { score: 81.2 }],
        ['test', { score: 74.3 }]
      ])
    };
  }
}));

vi.mock('./site', () => ({
  canon: (path: string) =>
    new URL(path.replace(/^\//, ''), 'https://kpshelkovo.online/815/compare/').toString()
}));

const loadMarkdown = () => import('./markdown');

const settlement = toDomain({
  name: 'КП Тестовый',
  short_name: 'Тестовый',
  slug: 'test',
  website: 'https://example.com',
  telegram: 'test_village',
  is_baseline: false,
  location: {
    address_text: 'Истринский район, деревня Тестовая',
    lat: 55.8,
    lng: 37.1,
    map_url: 'https://maps.example.com/test',
    district: 'Истринский район'
  },
  tariff: {
    date: '2026-05-01',
    value: 900,
    unit: 'rub_per_sotka',
    period: 'month',
    note: 'по данным УК'
  },
  lots: {
    count: 120,
    area_ha: 18,
    average_sotka: 12,
    average_note: 'публичная презентация'
  },
  infrastructure: {
    roads: 'asphalt',
    sidewalks: 'partial',
    lighting: 'yes',
    water: 'yes',
    checkpoints: 'yes'
  },
  common_spaces: {
    playgrounds: 'yes',
    sports: 'partial'
  },
  service_model: {
    garbage_collection: 'yes',
    snow_removal: 'partial'
  },
  management_company: {
    title: 'УК Тест',
    url: 'https://example.com/uk'
  },
  sources: [
    {
      title: 'Публичная презентация',
      url: 'https://example.com/source',
      type: 'official',
      date_checked: '2026-05-01',
      comment: 'тариф и инфраструктура'
    }
  ]
} satisfies RawSettlement);

describe('compare markdown navigation', () => {
  it('preserves the compound payment and its fallback lot-area assumption', async () => {
    const { buildSettlementMd } = await loadMarkdown();
    const estimated = {
      ...settlement,
      lots: undefined,
      tariff: {
        date: '2026-05-01',
        value: 6000,
        unit: 'perLot' as const,
        period: 'month' as const,
        parts: [
          { value: 6000, unit: 'perLot' as const, period: 'month' as const },
          { value: 100, unit: 'perSotka' as const, period: 'month' as const }
        ],
        normalizedPerSotkaMonth: 700,
        normalizedIsEstimate: true
      }
    };
    const markdown = buildSettlementMd({ settlement: estimated, baseline: settlement });
    expect(
      visibleWhitespace(
        markdown
          .split('\n')
          .filter((line) => /^(?:- Тариф:|Допущение:|- Часть |Итого для сравнения:)/u.test(line))
      )
    ).toMatchInlineSnapshot(`
      [
        "- Тариф: 6·000·₽/участок в месяц + 100·₽/сотка в месяц",
        "Допущение: 1 участок = 10 соток. Среднюю площадь участка по подтвержденным данным не нашли.",
        "- Часть 1. Указан за участок. (6·000·₽ / 1 месяц) / 10 соток = 600·₽/сотка в месяц",
        "- Часть 2. Указан за сотку. 100·₽ / 1 месяц = 100·₽/сотка в месяц",
        "Итого для сравнения: 700·₽/сотка в месяц.",
      ]
    `);
  });

  it('keeps discovery links on the markdown home page', async () => {
    const { buildHomeMd } = await loadMarkdown();

    expect(visibleWhitespace(await buildHomeMd())).toMatchInlineSnapshot(`
      "# Сравнение тарифов поселков

      Сравните коттеджные посёлки по тарифам, инфраструктуре, общественным пространствам, услугам и рейтингу качества среды. В разделе «Источники» каждой карточки указаны ссылки и даты проверки. Если тариф установлен за участок, в расчёте цены за сотку можно проверить, какую площадь взяли за основу.

      ## Навигация

      - Методика рейтинга: <https://kpshelkovo.online/815/compare/rating/index.md>
      - Полный JSON-файл: <https://kpshelkovo.online/815/compare/data/settlements.json>
      - JSON для списка и карты: <https://kpshelkovo.online/815/compare/data/explorer.json>

      ## Что здесь сравнивается

      - Поселков в базе: 2
      - Базовый поселок: КП Шелково (<https://kpshelkovo.online/815/compare/settlements/shelkovo/>)
      - Поселков дешевле Шелково: 1
      - Поселков дороже Шелково: 0

      ## Подборка поселков

      - [КП Шелково](https://kpshelkovo.online/815/compare/settlements/shelkovo/index.md) — тариф 100·₽/сотка; рейтинг 81,2/100; Истринский район
      - [КП Тестовый](https://kpshelkovo.online/815/compare/settlements/test/index.md) — тариф 90·₽/сотка; рейтинг 74,3/100; Истринский район

      ## Markdown-доступ

      - HTML-маршруты /815/compare/, /815/compare/rating/ и страницы поселков /815/compare/settlements/SLUG/ поддерживают заголовок Accept: text/markdown.
      - Прямые Markdown-адреса: /815/compare/index.md, /815/compare/rating/index.md, /815/compare/settlements/SLUG/index.md.

      ## Ограничения данных

      - Если факт не подтвержден источником, поле опускается.
      - Отсутствие поля означает «неизвестно», а не «точно нет».
      - [Полная лента поселков](https://kpshelkovo.online/815/compare/data/settlements.json) содержит весь набор; индекс выше показывает подборку.
      - [Облегченная лента](https://kpshelkovo.online/815/compare/data/explorer.json) нужна для списка и карты; исходные платежи и условия читайте в полной ленте.
      - Тариф намеренно не входит в формулу условного рейтинга.
      "
    `);
  });

  it('uses calculation values on the markdown rating page', async () => {
    const { buildRatingMd } = await loadMarkdown();
    const markdown = await buildRatingMd();
    const { adjustments, availabilityScores, groupWeights, neutralBlockScore } = RATING_METHODOLOGY;
    const percent = (value: number): string => formatPercentage(value, { signed: false });
    const distanceValues = RATING_METHODOLOGY.distancePoints.flatMap((point, index) => {
      const previous = RATING_METHODOLOGY.distancePoints[index - 1];

      return previous
        ? [
            `\`${previous.ringKm}\` до \`${point.ringKm} км\``,
            `\`${percent(previous.score)}\` до \`${percent(point.score)}\``
          ]
        : [`\`${point.ringKm} км\` за МКАД`, `\`${percent(point.score)}\` своих баллов`];
    });
    const lastDistancePoint = RATING_METHODOLOGY.distancePoints.at(-1)!;
    const expected = [
      'Главная в Markdown: <https://kpshelkovo.online/815/compare/index.md>',
      `rating = ${RATING_METHODOLOGY.scoreRange.max} * (infra * ${groupWeights.infrastructure} + spaces * ${groupWeights.commonSpaces} + service * ${groupWeights.serviceModel} + distance * ${groupWeights.distance})`,
      `Инфраструктура: ${percent(groupWeights.infrastructure)}`,
      `Общественные пространства: ${percent(groupWeights.commonSpaces)}`,
      `Сервисная модель: ${percent(groupWeights.serviceModel)}`,
      `Близость к Москве: ${percent(groupWeights.distance)}`,
      `\`yes = ${availabilityScores.yes}\`, \`partial = ${availabilityScores.partial}\`, \`no = ${availabilityScores.no}\``,
      `нейтральной середине \`${neutralBlockScore}\``,
      ...distanceValues,
      `После \`${lastDistancePoint.ringKm} км\` блок сохраняет минимум \`${percent(lastDistancePoint.score)}\``,
      `\`+${adjustments.waterInTariffBonus}\` к рейтингу`,
      `\`${adjustments.rabstvoPenalty}\` ${pluralize(adjustments.rabstvoPenalty, ['пункт', 'пункта', 'пунктов'])}`
    ];

    expect(expected.filter((value) => !markdown.includes(value))).toEqual([]);
  });

  it('keeps settlement facts and sources readable', async () => {
    const { buildSettlementMd } = await loadMarkdown();

    expect(
      visibleWhitespace(
        buildSettlementMd({
          settlement,
          comparison: {
            tariffDelta: -100,
            tariffDeltaPercent: -10,
            isCheaper: true
          },
          baseline: {
            ...settlement,
            name: 'КП Шелково',
            shortName: 'Шелково',
            slug: 'shelkovo',
            isBaseline: true,
            location: {
              ...settlement.location,
              lat: 55.7,
              lng: 37
            }
          },
          rating: {
            score: 74.3,
            km: 25.4,
            ring: 12.1
          }
        })
      )
    ).toMatchInlineSnapshot(`
      "# КП Тестовый

      - HTML: <https://kpshelkovo.online/815/compare/settlements/test/>
      - Markdown: <https://kpshelkovo.online/815/compare/settlements/test/index.md>
      - Район: Истринский район
      - Адрес: Истринский район, деревня Тестовая
      - Тариф: 900·₽/сотка в месяц
      - Дата сведений о тарифе: май 2026 (по источнику или по дате записи суммы в сравнении).
      - Примечание к тарифу: по данным УК
      - Количество участков/домовладений: 120
      - Площадь поселка: 18 га
      - Средняя площадь участка: 12 сот.
      - Основание для средней площади: публичная презентация
      - Условный рейтинг: 74,3/100
      - Примерное расстояние от Москвы: \\~30 км
      - Примерное расстояние за МКАД: \\~10 км
      - Расстояние от Шелково: \\~10 км
      - Сравнение с Шелково: Дешевле Шелково на 100·₽ (10%).
      - Управляющая компания: УК Тест — <https://example.com/uk>
      - Сайт: <https://example.com>
      - Telegram: <https://t.me/test_village>
      - Карта: <https://maps.example.com/test>

      Отсутствующие признаки в разделах ниже означают, что данные не подтверждены источниками.

      ## Инфраструктура

      - Дороги: асфальт
      - Тротуары: частично
      - Освещение: есть
      - Центральная вода: есть
      - КПП: есть

      ## Общественные пространства

      - Детские площадки: есть
      - Спорт: частично

      ## Сервисная модель

      - Вывоз мусора: есть
      - Уборка снега: частично

      ## Источники

      - 1 мая — официальный источник — Публичная презентация: <https://example.com/source> (тариф и инфраструктура)
      "
    `);
  });

  it('limits generated map links while preserving explicit links and the source point', async () => {
    const { buildSettlementMd } = await loadMarkdown();
    const location = {
      ...settlement.location,
      lat: 55.123456789123,
      lng: 38.987654321987,
      mapUrl: undefined
    };
    const item = { ...settlement, location };
    const savedUrl = 'https://example.com/map?pt=38.987654321987,55.123456789123';

    const generated = buildSettlementMd({ settlement: item, baseline: item });
    const explicit = buildSettlementMd({
      settlement: { ...item, location: { ...location, mapUrl: savedUrl } },
      baseline: item
    });

    expect(generated).toContain('https://yandex.ru/maps/?pt=38.98765432,55.12345679&z=15&l=map');
    expect(explicit).toContain(savedUrl);
    expect(location.lat).toBe(55.123456789123);
    expect(location.lng).toBe(38.987654321987);
  });
});
