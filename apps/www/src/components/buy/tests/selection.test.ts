// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  comparisonLink,
  priceExtras,
  replaceComparison,
  restoreSelection,
  saveSelection,
  toggleCode,
  updateFavorites
} from '../selection';

const catalog = new Map(
  ['SHP-A1', 'SHF-A1', 'SHV-A2', 'SHR-A3', 'SHR-A4', 'SHR-A5', 'SHR-A6'].map((code) => [code, true])
);

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('Выбор участков', () => {
  it('старая вкладка сохраняет в избранном участки из нового каталога, но не показывает их', () => {
    saveSelection('favorites', ['SHV-A7']);
    const result = updateFavorites(catalog, [], 'SHV-A2');
    expect(result.favorites).toEqual(['SHV-A2']);
    expect(localStorage.getItem('buy.favorites')).toBe('SHV-A7,SHV-A2');
  });

  it('восстанавливает актуальные позиции по ссылке независимо от личных списков', () => {
    saveSelection('favorites', ['SHV-A2', 'SHV-A7']);
    saveSelection('compared', ['SHR-A3', 'SHR-A4']);
    const link = comparisonLink(location.origin, ['SHF-A1', 'SHV-A7', 'SHP-A1', 'SHF-A1']);
    const url = new URL(link);
    expect(url.search).toBe('?compare=SHF-A1,SHV-A7,SHP-A1,SHF-A1');
    expect(restoreSelection(catalog, url.searchParams.get('compare'))).toMatchInlineSnapshot(`
      {
        "compared": [
          "SHF-A1",
          "SHP-A1",
        ],
        "favorites": [
          "SHV-A2",
        ],
        "missing": true,
        "truncated": false,
        "unavailable": false,
      }
    `);
    expect(restoreSelection(catalog, null).compared).toEqual(['SHR-A3', 'SHR-A4']);
  });

  it('не заменяет исчезнувшие предложения личным списком и ограничивает сравнение шестью', () => {
    saveSelection('compared', ['SHR-A3', 'SHR-A4']);
    expect(restoreSelection(catalog, 'SHV-A7').compared).toEqual([]);
    const codes = [...catalog.keys()];
    expect(restoreSelection(catalog, codes.join(',')).compared).toEqual(codes.slice(0, 6));
  });

  it('сохраняет фильтр, фрагмент и состояние истории при удалении и очистке', () => {
    history.replaceState({ page: 2 }, '', '/buy/?sort=area&compare=SHP-A1,SHF-A1,SHV-A2#offers');
    const selection = restoreSelection(catalog, new URL(location.href).searchParams.get('compare'));
    replaceComparison(toggleCode(selection.compared, 'SHF-A1'));
    expect(new URL(location.href).searchParams.get('compare')).toBe('SHP-A1,SHV-A2');
    replaceComparison(['SHV-A2']);
    expect(new URL(location.href).searchParams.get('compare')).toBe('SHV-A2');
    replaceComparison([]);
    expect(location.href).toBe(`${location.origin}/buy/?sort=area#offers`);
    expect(history.state).toEqual({ page: 2 });
  });

  it('при запрете хранилища можно открыть ссылку и изменить выбор', () => {
    vi.stubGlobal('localStorage', undefined);
    const selection = restoreSelection(catalog, 'SHF-A1,SHP-A1');
    const favorites = toggleCode(selection.favorites, 'SHP-A1');
    expect(saveSelection('favorites', favorites)).toBe(false);
    expect(toggleCode(selection.compared, favorites[0]!)).toEqual(['SHF-A1']);
  });

  it('пересчитывает разницу после удаления минимума, пропускает неизвестные и равные цены', () => {
    const prices = [undefined, 800000, 700000, 800000];
    expect(priceExtras(prices)).toEqual([undefined, 100000, undefined, 100000]);
    prices.splice(2, 1);
    expect(priceExtras(prices)).toEqual([undefined, undefined, undefined]);
  });
});
