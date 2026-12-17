export interface ParcelListing {
  /** Полная цена частного предложения в рублях. */
  readonly price: number;
  readonly url: string;
  readonly publishedOn: string;
  /** Пустой объект означает, что дом есть, но площадь неизвестна. */
  readonly house?: { readonly areaM2?: number };
}
