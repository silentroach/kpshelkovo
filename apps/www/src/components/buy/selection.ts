export const compareLimit = 6;

export const toggleCode = (codes: readonly string[], code: string) =>
  codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code];

const codes = (value: string) => [...new Set(value.split(',').filter(Boolean))];

// Переживает переходы ClientRouter между каталогами при запрете localStorage.
export const tabSelection = new Map<string, string>();

function readCodes(key: string) {
  const temporary = tabSelection.get(key);
  if (temporary !== undefined) {
    return codes(temporary);
  }
  try {
    return codes(localStorage.getItem(key) ?? '');
  } catch {
    tabSelection.set(key, '');
    return;
  }
}

export function restoreSelection(catalog: ReadonlyMap<string, unknown>, link: string | null) {
  const favorites = readCodes('buy.favorites');
  const requested = link === null ? readCodes('buy.compared') : codes(link);
  const available = requested?.filter((code) => catalog.has(code)) ?? [];
  return {
    favorites: favorites?.filter((code) => catalog.has(code)) ?? [],
    compared: available.slice(0, compareLimit),
    missing: available.length < (requested?.length ?? 0),
    truncated: available.length > compareLimit,
    unavailable: !favorites || !requested
  };
}

export function saveSelection(key: 'favorites' | 'compared', codes: readonly string[]) {
  const name = `buy.${key}`;
  const value = codes.join(',');
  if (!tabSelection.has(name)) {
    try {
      localStorage.setItem(name, value);
      return true;
    } catch {
      // После отказа записи localStorage содержит устаревший выбор.
    }
  }
  tabSelection.set(name, value);
  return false;
}

export function updateFavorites(
  catalog: ReadonlyMap<string, unknown>,
  visible: readonly string[],
  code: string
) {
  const stored = readCodes('buy.favorites');
  const next = new Set(stored ?? visible);
  if (visible.includes(code)) {
    next.delete(code);
  } else {
    next.add(code);
  }
  const favorites = [...next];
  return {
    favorites: favorites.filter((item) => catalog.has(item)),
    saved: saveSelection('favorites', favorites)
  };
}

export const comparisonLink = (origin: string, codes: readonly string[]) =>
  `${origin}/buy/?compare=${codes.map(encodeURIComponent).join(',')}`;

export function replaceComparison(codes: readonly string[]) {
  const url = new URL(location.href);
  if (!url.searchParams.has('compare')) {
    return;
  }
  if (codes.length) {
    url.searchParams.set('compare', codes.join(','));
  } else {
    url.searchParams.delete('compare');
  }
  history.replaceState(history.state, '', url);
}

export function priceExtras(prices: readonly number[]) {
  const minimum = Math.min(...prices);
  return prices.map((price) => (price > minimum ? price - minimum : undefined));
}
