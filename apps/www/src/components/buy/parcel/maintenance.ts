import { monthlyRatePerSotka } from '@shelkovo/data/maintenance';

export function maintenance(areaM2?: number) {
  if (!areaM2) {
    return;
  }

  const monthlyKopecks = areaM2 * monthlyRatePerSotka;
  return {
    month: Math.round(monthlyKopecks / 100),
    year: Math.round((monthlyKopecks * 12) / 100)
  };
}
