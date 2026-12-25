const partNames: Readonly<Record<string, string>> = {
  shr: 'Шелково Ривер',
  shf: 'Шелково Форест',
  shp: 'Шелково Парк',
  shv: 'Шелково Вилладж'
};

export const parcelNumber = (code: string): string => code.slice(code.indexOf('-') + 1);

export const parcelPartName = (code: string): string =>
  partNames[code.slice(0, 3).toLowerCase()] ?? '';

export function parcelMatchContext(part: string, aliases: readonly string[], query: string) {
  const name = partNames[part];
  if (!name) {
    return;
  }
  const alias = aliases.find((code) => code === query || parcelNumber(code) === query);
  return alias ? `${name} · также ${alias}` : name;
}
