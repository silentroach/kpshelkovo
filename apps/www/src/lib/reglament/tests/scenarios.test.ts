import { expect, it } from 'vitest';

import { scenarios } from '@/lib/reglament/scenarios';

it('возвращает 16 сочетаний и исходную ставку с нулевой разницей', () => {
  expect(scenarios).toHaveLength(16);
  expect(scenarios).toContainEqual({
    area: true,
    frequency: true,
    wages: true,
    profit: true,
    rate: 902.07,
    difference: 0
  });
});

it.each([
  // Площадь, частота, ставки ОК, прибыль, ожидаемый тариф в копейках.
  [true, true, true, true, 90207],
  [false, true, true, true, 58920],
  [true, true, false, true, 73735],
  [false, true, false, true, 47632],
  [true, true, true, false, 79013],
  [false, true, true, false, 51182],
  [true, true, false, false, 65618],
  [false, true, false, false, 42003],
  [true, false, true, true, 65349],
  [false, false, true, true, 54920],
  [true, false, false, true, 52996],
  [false, false, false, true, 44295],
  [true, false, true, false, 56900],
  [false, false, true, false, 47624],
  [true, false, false, false, 46855],
  [false, false, false, false, 38984]
] as const)(
  'площадь %s, частота %s, ставки ОК %s, прибыль %s: %i коп. за сотку в месяц',
  (area, frequency, wages, profit, expected) => {
    const scenario = scenarios.find(
      (item) =>
        item.area === area &&
        item.frequency === frequency &&
        item.wages === wages &&
        item.profit === profit
    );
    expect(scenario?.rate).toBeCloseTo(expected / 100, 2);
    expect(scenario?.difference).toBeCloseTo((expected - 90207) / 100, 2);
  }
);

it('сохраняет точность совместного пересчёта до вывода', () => {
  const minimum = scenarios.find(
    ({ area, frequency, wages, profit }) => !area && !frequency && !wages && !profit
  );
  expect(minimum?.rate).toBeCloseTo(389.837840173, 9);
  expect(minimum?.difference).toBeCloseTo(-512.232159827, 9);
});
