import type { RawParcel } from '@shelkovo/parcels/raw';

export const ownershipParcels = (records: readonly RawParcel[]) =>
  records
    .toSorted((a, b) => a.code.localeCompare(b.code, 'en'))
    .map(({ code, aliases, cadastral_number, cadastral_parts }) => ({
      code,
      aliases: aliases.toSorted(),
      parts: cadastral_parts
        ?.toSorted((a, b) => a.cadastral_number.localeCompare(b.cadastral_number, 'en'))
        .map((part) => ({ cadastralNumber: part.cadastral_number, areaM2: part.area_m2 })) ?? [
        { cadastralNumber: cadastral_number! }
      ]
    }));
