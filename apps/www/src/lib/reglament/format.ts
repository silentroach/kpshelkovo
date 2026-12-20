import { createNumberFormatterRu } from '@shelkovo/format';

const MONEY_OPTIONS = {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0
} as const;

const NBSP = '\u00A0';

export const formatReglamentNumber = createNumberFormatterRu(MONEY_OPTIONS);

export const formatReglamentMoney = (value: number): string =>
  `${formatReglamentNumber(value)}${NBSP}₽`;

export const formatReglamentAnnualMoney = (value: number): string =>
  `${formatReglamentMoney(value)}/год`;

export const formatReglamentTariff = (value: number): string =>
  `${formatReglamentMoney(value)}/сотка`;
