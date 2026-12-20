import area from '@/data/reglament/scenarios/area.md?raw';
import drainageShort from '@/data/reglament/scenarios/drainage-short.md?raw';
import drainage from '@/data/reglament/scenarios/drainage.md?raw';
import frequency from '@/data/reglament/scenarios/frequency.md?raw';
import profit from '@/data/reglament/scenarios/profit.md?raw';
import timeShort from '@/data/reglament/scenarios/time-short.md?raw';
import time from '@/data/reglament/scenarios/time.md?raw';
import wages from '@/data/reglament/scenarios/wages.md?raw';

import { scenarios } from './scenarios';

export const scenarioTitle = 'Аномалии сметы';
export const calculatorTitle = 'Калькулятор тарифа';
export const examplesTitle = 'Дополнительно';
export const examplesNote =
  'Думаете, у ОК на этом всё? Вот ещё две странности из исходной сметы. В итог калькулятора мы их не включали.';
export const scenarioRows = [
  {
    id: 'area',
    title: 'Площадь полива',
    question: 'Какие дороги учли?',
    caption: 'У ОК щебень тоже асфальт?',
    checked: 'Все дороги: 81 778 м²',
    unchecked: 'Только асфальт: 13 160 м²',
    body: area
  },
  {
    id: 'frequency',
    title: 'Частота полива',
    question: 'Сколько дней в смете?',
    caption: 'Поливать дороги три раза в день. Серьёзно?',
    checked: 'Три раза в день, 234 раза за сезон',
    unchecked: 'Раз в день, 78 раз за сезон',
    body: frequency
  },
  {
    id: 'wages',
    title: 'Ставки оплаты труда',
    question: 'Как сравнить ставки?',
    caption:
      'В сборнике, на который ссылается ОК, индекс 56,04. Почему по ставкам ОК выходит 77,86?',
    checked: 'По расценкам ОК Комфорт',
    unchecked: 'По областному индексу 56,04',
    body: wages
  },
  {
    id: 'profit',
    title: 'Плановая прибыль',
    question: 'Как считают прибыль?',
    caption:
      '@ykizilov говорил, что ОК надо [хотя бы выйти в ноль.](/meetings/2026-02-21-ok/#t-00-34-24) В регламенте с прибылью всё в порядке: заложили 22,74 млн ₽.',
    checked: '40% фонда оплаты труда плюс надбавка по УСН',
    unchecked: 'Без прибыли и надбавки по УСН',
    body: profit
  },
  {
    id: 'time',
    title: 'Время полива',
    caption: 'ОК насчитала 22 389 часов за 78 дней. По 287 машино-часов в день!',
    question: 'Сколько длится рейс?',
    short: timeShort,
    body: time
  },
  {
    id: 'drainage',
    title: 'Очистка канав',
    caption:
      'ОК заложила в смету 15 уборок за лето. За весь год мы видели одну-две. И то почистили не все ливнёвки.',
    question: 'Как учли грунт?',
    short: drainageShort,
    body: drainage
  }
] as const;

const rubles = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const money = (value: number): string =>
  `${rubles.format(value === 0 ? 0 : value).replace('-', '−')}\u00a0₽`;

const options = scenarioRows.filter((row) => 'checked' in row);
export const results = scenarios.map((scenario) => ({
  key: options.map((row) => Number(scenario[row.id])).join(''),
  rate: money(scenario.rate),
  difference: money(scenario.difference)
}));

const baseline = results.find((result) => result.key === '1111');
if (!baseline) {
  throw new Error('Нет исходного расчёта по смете');
}

export const initialResult = baseline;
export const introduction = `По смете ОК Комфорт на 2026 год за сотку выходит ${baseline.rate} в месяц.`;
export const instructions =
  'Снимайте галочки, чтобы посчитать, каким был бы тариф без этих аномалий. Для калькулятора мы выбрали только самые крупные из тех, что нашли в смете ОК.';
