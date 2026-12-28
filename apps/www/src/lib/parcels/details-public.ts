import { ParcelDetailsPublicSchema, type ParcelDetailsPublicDto } from './details-public-schema';
import { currentDeveloperPrice } from './offers';
import type { Parcel } from './types';

export const buildParcelDetailsPayload = (parcel: Parcel): ParcelDetailsPublicDto => {
  const latest = currentDeveloperPrice(parcel);
  return ParcelDetailsPublicSchema.parse({
    code: parcel.code,
    status: parcel.status,
    area: parcel.areaM2,
    price: {
      last: latest?.price,
      history: parcel.priceHistory.map(({ on, price }) => [on, price])
    }
  });
};
