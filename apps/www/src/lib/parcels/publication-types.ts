import type { ParcelPriceObservation } from './types.ts';

export interface ListingSeries {
  readonly publishedOn: string;
  readonly house: boolean;
  readonly observations: readonly ParcelPriceObservation[];
}

export interface PublicationRecord {
  /** История присоединённой записи без привязки к текущим позициям. */
  readonly archived?: boolean;
  readonly numbers: readonly string[];
  /** Копия наблюдений из frontmatter только на время отсутствия записи. */
  readonly genplan?: {
    readonly history: readonly ParcelPriceObservation[];
    readonly house: boolean;
  };
  readonly series: readonly (ListingSeries & { readonly closed: boolean })[];
}

export interface PublicationBinding {
  readonly code: string;
  /** Прежний ключ позиции: отсортированные кадастровые номера через запятую. */
  readonly retained: string;
  readonly absorbed: readonly string[];
}
