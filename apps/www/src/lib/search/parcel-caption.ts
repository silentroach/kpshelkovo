import type { ParcelMapPublicDto } from '../parcels/map-public-schema.ts';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export const parcelCaption = ({
  area,
  price,
  status,
  listing,
  house
}: Pick<ParcelMapPublicDto[number], 'area' | 'price' | 'status' | 'listing' | 'house'>): string => {
  const currentPrice = listing?.price ?? price;
  const details: string[] = [];
  if (currentPrice) {
    details.push('В продаже');
  }
  if (area) {
    details.push(`${number.format(area / 100)}\u00a0сот.`);
  }
  if (currentPrice) {
    if (house) {
      details.push(house.areaM2 ? `дом ${number.format(house.areaM2)}\u00a0м²` : 'с домом');
    }
    details.push(`${number.format(currentPrice)}\u00a0₽`);
    if (!listing && status === 'reserved') {
      details.push('забронирован');
    }
  }
  return details.join(' · ');
};
