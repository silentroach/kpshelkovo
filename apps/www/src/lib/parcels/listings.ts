import { parse } from 'yaml';

import { ParcelListingsSchema } from './listing-schema.ts';
import type { ParcelListing } from './listing-types.ts';
import type { RawParcel } from './raw-schema.ts';

export const resolveParcelListings = (
  yaml: string,
  records: readonly { readonly data: RawParcel }[]
): ReadonlyMap<string, ParcelListing> => {
  const result = ParcelListingsSchema.safeParse(parse(yaml));
  if (!result.success) {
    throw new Error(`listings.yaml: ${result.error.message}`);
  }

  const listings = new Map<string, ParcelListing>();
  const origins = new Map<string, string>();
  for (const [index, raw] of result.data.entries()) {
    const origin = `listings.yaml #${index + 1} (${raw.parcel})`;
    const matches = records.filter(
      ({ data }) => data.code === raw.parcel || data.aliases.includes(raw.parcel)
    );
    const record = matches[0];
    if (!record) {
      throw new Error(`${origin}: missing parcel`);
    }
    if (matches.length > 1) {
      throw new Error(`${origin}: ambiguous parcel`);
    }

    const parcel = record.data;
    const previous = origins.get(parcel.code);
    if (previous) {
      throw new Error(`${origin} conflicts with ${previous} for ${parcel.code}`);
    }

    const numbers = parcel.cadastral_parts?.map((part) => part.cadastral_number) ?? [
      parcel.cadastral_number!
    ];
    if (
      numbers.length !== raw.cadastral_numbers.length ||
      numbers.some((number) => !raw.cadastral_numbers.includes(number))
    ) {
      throw new Error(
        `${origin}: cadastral composition changed: ${raw.cadastral_numbers.join(', ')} → ${numbers.join(', ')}`
      );
    }

    origins.set(parcel.code, origin);
    listings.set(parcel.code, {
      price: raw.price,
      url: raw.url,
      publishedOn: raw.published_on,
      house: raw.house ? { areaM2: raw.house.area_m2 } : undefined
    });
  }
  return listings;
};
