import { estimate2026 } from '@/data/reglament/estimate-2026';
import { cleaningResources } from '@/data/reglament/estimate-details-2026/cleaning';
import { fullReglamentDataset2026 } from '@/data/reglament/full-2026';

import type { TariffScenario } from './scenarios.types';

const rows = estimate2026.sections.flatMap((section) => section.rows);
const watering = rows.find((row) => row.id === 'cleaning-summer-mechanized')?.baseline;
const dispatcher = rows.find((row) => row.id === 'security-dispatch')?.baseline.breakdown.fot;
const water = cleaningResources.find(
  (resource) => resource.id === 'cleaning-summer-mechanized-water'
)?.total_rub.value;
const asphalt = fullReglamentDataset2026.common_assets.find((asset) => asset.id === 'roads-asphalt')
  ?.total.value;
if (!watering?.base || !dispatcher || !water || !asphalt) {
  throw new Error('Не хватает данных о поливе, дорогах или диспетчере в смете 2026 года');
}

const asphaltShare = asphalt / watering.base.value;
// Регламент, с. 15, 135: 234 прохода по три в день. Оставляем один в те же дни.
const singlePassShare = 78 / 234;
// ТЕР Московской области, I квартал 2026, техническая часть, п. 2.3.1:
// https://www.moexp.ru/services/tsenoobrazovanie/sborniki-raschetnykh-indeksov-perescheta-stoimosti/
// Индекс ОК восстановлен по ставкам (664,15 / 8,53, регламент, с. 7–8, 33).
const regionalWageShare = 56.04 / 77.86;

const indexedWages = rows
  .filter((row) => row.id !== 'security-dispatch')
  .reduce((sum, row) => sum + row.baseline.breakdown.fot, 0);
const driver = watering.breakdown.machinist_salary;
const wateringCosts = watering.breakdown.machines + water;
const { coefficients, baseline, tariff_area_sotki } = estimate2026;
const costFactor = 1 + coefficients.insurance_rate + coefficients.overhead_rate;
const profitFactor = coefficients.profit_rate * (1 + coefficients.usn_rate);
const originalCost = (indexedWages + dispatcher) * (costFactor + profitFactor);

const calculate = (
  area: boolean,
  frequency: boolean,
  wages: boolean,
  profit: boolean
): TariffScenario => {
  const share = (area ? 1 : asphaltShare) * (frequency ? 1 : singlePassShare);
  const remainingWages = indexedWages - driver * (1 - share);
  const newPayroll = remainingWages * (wages ? 1 : regionalWageShare) + dispatcher;
  const newCost = newPayroll * (costFactor + (profit ? profitFactor : 0));
  const annualChange =
    (newCost - originalCost + wateringCosts * (share - 1)) * (1 + coefficients.vat_rate);
  const difference = annualChange / (tariff_area_sotki * 12);
  // Опубликованная ставка на копейку выше результата деления годовой суммы.
  const rate = baseline.tariff_per_sotka_month + difference;
  return { area, frequency, wages, profit, rate, difference };
};

const choices = [true, false];
export const scenarios: readonly TariffScenario[] = choices.flatMap((frequency) =>
  choices.flatMap((profit) =>
    choices.flatMap((wages) => choices.map((area) => calculate(area, frequency, wages, profit)))
  )
);
