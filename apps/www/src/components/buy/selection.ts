export const compareLimit = 6;

export const toggleCode = (codes: readonly string[], code: string) =>
  codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code];

export function restoreSelection(catalog: ReadonlyMap<string, unknown>, link: string | null) {
  let unavailable = false;
  const read = (key: string) => {
    try {
      return localStorage.getItem(key) ?? '';
    } catch {
      unavailable = true;
      return '';
    }
  };
  const codes = (value: string) => [...new Set(value.split(',').filter(Boolean))];
  const active = (code: string) => catalog.has(code);
  const favorites = codes(read('buy.favorites')).filter(active);
  const requested = codes(link ?? read('buy.compared'));
  const available = requested.filter(active);
  return {
    favorites,
    compared: available.slice(0, compareLimit),
    missing: available.length < requested.length,
    truncated: available.length > compareLimit,
    unavailable
  };
}

export function saveSelection(key: 'favorites' | 'compared', codes: readonly string[]) {
  try {
    localStorage.setItem(`buy.${key}`, codes.join(','));
    return true;
  } catch {
    return false;
  }
}

export const comparisonLink = (origin: string, codes: readonly string[]) =>
  `${origin}/buy/?compare=${codes.map(encodeURIComponent).join(',')}`;

export function replaceComparison(codes: readonly string[]) {
  const url = new URL(location.href);
  if (!url.searchParams.has('compare')) return;
  if (codes.length >= 2) url.searchParams.set('compare', codes.join(','));
  else url.searchParams.delete('compare');
  history.replaceState(history.state, '', url);
}

export function priceExtras(prices: readonly (number | undefined)[]) {
  const minimum = Math.min(...prices.filter((price) => price !== undefined));
  return prices.map((price) =>
    price !== undefined && price > minimum ? price - minimum : undefined
  );
}
