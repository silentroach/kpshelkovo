import { sortParcelFeatures } from './genplan-mapper.ts';
import { projectNspdGeometry } from './projection.ts';
import type { PublicationBinding } from './publication-types.ts';
import { RawParcelSchema } from './raw-schema.ts';
import { resolveParcels } from './resolve.ts';
import type {
  ConfirmedMatches,
  MappedGenplanPlot,
  MappedGenplanSnapshot,
  NspdSnapshot
} from './source-types.ts';
import { parcelRecordPath } from './source.ts';
import type { ParcelPriceObservation } from './types.ts';
import type { ParcelChange, ParcelUpdate, RawOfferFields, SavedParcel } from './update-types.ts';

const same = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const numbersOf = ({ data }: SavedParcel) =>
  data.cadastral_parts?.map((part) => part.cadastral_number) ?? [data.cadastral_number!];

export const cadastralKey = (record: SavedParcel): string => numbersOf(record).sort().join();

/** Не приписываем состав всем старым наблюдениям при смене предложения без цены. */
export const legacyPriceHouse = (
  last: ParcelPriceObservation | undefined,
  previousHouse: boolean,
  currentHouse: boolean
) =>
  last && last.house === undefined && previousHouse !== currentHouse ? previousHouse : undefined;

/** Продолжаем неразмеченную серию до первой известной смены состава. */
export const nextPriceObservation = (
  last: ParcelPriceObservation | undefined,
  previousHouse: boolean,
  current: ParcelPriceObservation & { readonly house: boolean }
): ParcelPriceObservation | undefined => {
  if (!last || (last.house ?? previousHouse) !== current.house) {
    return current;
  }
  if (last.price === current.price) {
    return;
  }
  return last.house === undefined ? { on: current.on, price: current.price } : current;
};

const offerFields = (plot: MappedGenplanPlot): RawOfferFields => ({
  secondary_sale: plot.secondarySale,
  house: plot.house && { area_m2: plot.house.areaM2 }
});

const agreedOfferFields = (
  plots: readonly MappedGenplanPlot[],
  conflicts: string[],
  previous?: RawOfferFields
): RawOfferFields => {
  const offers = plots.map(offerFields);
  const codes = plots.map((plot) => plot.code).join(', ');
  const agreed = <K extends keyof RawOfferFields>(field: K): RawOfferFields[K] => {
    const value = offers[0]![field];
    if (offers.every((offer) => same(offer[field], value))) {
      return value;
    }
    conflicts.push(`${codes}: conflicting ${field}`);
    return previous?.[field];
  };
  return {
    secondary_sale: agreed('secondary_sale'),
    house: agreed('house')
  };
};

export const reconcileParcels = (
  genplans: readonly MappedGenplanSnapshot[],
  nspd: NspdSnapshot,
  matches: ConfirmedMatches,
  previous: readonly SavedParcel[]
): ParcelUpdate => {
  const resolution = resolveParcels(genplans, nspd, matches);
  const { candidates } = resolution;
  const unresolved = [...resolution.unresolved];
  const conflicts = [...resolution.conflicts];
  const observationDates = new Map(
    genplans.flatMap(({ plots, observedOn }) => plots.map((plot) => [plot, observedOn] as const))
  );
  const byNumber = new Map(
    previous.flatMap((record) => numbersOf(record).map((number) => [number, record] as const))
  );
  const byCode = new Map(
    previous.flatMap((record) =>
      [record.data.code, ...record.data.aliases].map((code) => [code, record] as const)
    )
  );
  const records: ParcelChange[] = [];
  const bindings: PublicationBinding[] = [];
  const added: string[] = [];
  const renamed: string[] = [];
  const geometryChanged: string[] = [];
  const detailsChanged: string[] = [];
  const consumed = new Set<SavedParcel>();

  for (const candidate of candidates) {
    const codes = candidate.plots.map((plot) => plot.code);
    const numbers = candidate.parts?.map((part) => part.properties.cadastralNumber) ?? [
      candidate.cadastralNumber
    ];
    const ancestors = new Set(
      codes.map((code) => byCode.get(code)).filter((record) => record !== undefined)
    );
    const owners = numbers
      .map((number) => byNumber.get(number))
      .filter((item) => item !== undefined);
    const previousRecord = byCode.get(codes[0]!);
    const sameCodes =
      previousRecord &&
      same([previousRecord.data.code, ...previousRecord.data.aliases].sort(), codes.toSorted());
    const group =
      candidate.parts || [...ancestors, ...owners].some(({ data }) => data.cadastral_parts);
    const conflict = sameCodes
      ? owners.some((owner) => owner !== previousRecord)
      : group && (ancestors.size || owners.length);
    if (conflict) {
      throw new Error(
        `${codes.join(', ')}: cadastral group identity changed; check ${numbers.join(', ')}`
      );
    }
    let retained: SavedParcel | undefined = sameCodes ? previousRecord : owners[0];
    if (!retained && ancestors.size) {
      const selected = candidate.match?.primary_code;
      retained = selected ? byCode.get(selected) : undefined;
      if (!retained || !ancestors.has(retained)) {
        unresolved.push(
          `${codes.join(', ')}: choose primary_code for new cadastral number ${candidate.cadastralNumber}`
        );
        continue;
      }
    }
    if (!retained && codes.length > 1 && !candidate.match?.primary_code) {
      unresolved.push(`${codes.join(', ')}: choose primary_code for ${candidate.cadastralNumber}`);
      continue;
    }
    if (retained) {
      ancestors.add(retained);
    }
    for (const record of ancestors) {
      if (consumed.has(record)) {
        throw new Error(
          `${codes.join(', ')}: previous record ${record.path} would be reused twice`
        );
      }
      consumed.add(record);
    }

    const code =
      retained && codes.includes(retained.data.code)
        ? retained.data.code
        : candidate.match?.primary_code && codes.includes(candidate.match.primary_code)
          ? candidate.match.primary_code
          : codes[0];
    if (!code) {
      throw new Error(`empty candidate ${candidate.cadastralNumber}`);
    }
    const aliases = codes.filter((item) => item !== code);
    if (retained) {
      const absorbed = [...ancestors].filter((record) => record !== retained).map(cadastralKey);
      const key = cadastralKey(retained);
      if (absorbed.length || key !== numbers.sort().join()) {
        bindings.push({ code, retained: key, absorbed });
      }
    }
    const statuses = new Set(candidate.plots.map((plot) => plot.status));
    const status = statuses.size === 1 ? candidate.plots[0]?.status : retained?.data.status;
    if (statuses.size > 1) {
      conflicts.push(`${code}: statuses ${[...statuses].join(', ')}; kept ${status ?? 'unknown'}`);
    }
    const features = sortParcelFeatures(candidate.plots.flatMap((plot) => plot.features));
    const priceHistory = [...(retained?.data.price_history ?? [])];
    const previousHouse = retained?.data.last_price_house ?? !!retained?.data.house;
    const selectedPriceCode =
      candidate.plots.length === 1 && (!candidate.match || candidate.match.codes.length === 1)
        ? candidate.plots[0]?.code
        : candidate.match?.price_source_code;
    const pricePlot = candidate.plots.find((plot) => plot.code === selectedPriceCode);
    const prices = candidate.plots.filter((plot) => plot.priceRub);
    if (
      !selectedPriceCode &&
      prices.length &&
      statuses.size === 1 &&
      (status === 'available' || status === 'reserved')
    ) {
      conflicts.push(
        `${code}: part prices ${prices.map((plot) => `${plot.code}=${plot.priceRub}`).join(', ')}; kept ${priceHistory.at(-1)?.price ?? 'unknown'} (whole-parcel price unconfirmed)`
      );
    }
    let offer: RawOfferFields | undefined = retained?.data;
    if (pricePlot) {
      const observedOn = observationDates.get(pricePlot);
      if (!observedOn) {
        throw new Error(`missing date for ${pricePlot.code}`);
      }
      const last = priceHistory.at(-1);
      if (last && last.on > observedOn) {
        conflicts.push(`${code}: source date ${observedOn} predates price history ${last.on}`);
      } else {
        offer = offerFields(pricePlot);
        if (
          statuses.size === 1 &&
          (status === 'available' || status === 'reserved') &&
          pricePlot.priceRub
        ) {
          const observation = nextPriceObservation(last, previousHouse, {
            on: observedOn,
            price: pricePlot.priceRub,
            house: !!offer.house
          });
          if (observation) {
            priceHistory.push(observation);
          }
        }
      }
    } else if (selectedPriceCode) {
      conflicts.push(`${code}: missing whole-parcel offer source ${selectedPriceCode}`);
    } else {
      offer = agreedOfferFields(candidate.plots, conflicts, retained?.data);
    }
    const parts = candidate.parts?.map((part) => ({
      cadastral_number: part.properties.cadastralNumber,
      geometry: projectNspdGeometry(part.geometry, part.properties.cadastralNumber),
      area_m2: part.properties.area
    }));
    const data = RawParcelSchema.parse({
      code,
      aliases,
      cadastral_number: parts ? undefined : candidate.cadastralNumber,
      geometry: parts
        ? undefined
        : projectNspdGeometry(
            candidate.feature.geometry,
            candidate.feature.properties.cadastralNumber
          ),
      area_m2: parts ? undefined : candidate.feature.properties.area,
      cadastral_parts: parts,
      status,
      features,
      secondary_sale: offer?.secondary_sale,
      house: offer?.house,
      last_price_house: legacyPriceHouse(priceHistory.at(-1), previousHouse, !!offer?.house),
      price_history: priceHistory
    });
    const path = parcelRecordPath(code);
    records.push({ path, data, body: retained?.body ?? '' });
    if (!retained) {
      added.push(path);
    } else {
      if (retained.path !== path) {
        renamed.push(`${retained.path} -> ${path}`);
      }
      if (
        !same(retained.data.geometry, data.geometry) ||
        !same(
          retained.data.cadastral_parts?.map((part) => part.geometry),
          data.cadastral_parts?.map((part) => part.geometry)
        )
      ) {
        geometryChanged.push(path);
      }
      if (
        !same(
          {
            ...retained.data,
            geometry: undefined,
            cadastral_parts: retained.data.cadastral_parts?.map((part) => ({
              ...part,
              geometry: undefined
            }))
          },
          {
            ...data,
            geometry: undefined,
            cadastral_parts: data.cadastral_parts?.map((part) => ({ ...part, geometry: undefined }))
          }
        )
      ) {
        detailsChanged.push(path);
      }
    }
  }
  const currentPaths = new Set(records.map((record) => record.path));
  if (currentPaths.size !== records.length) {
    throw new Error('duplicate parcel paths after reconciliation');
  }
  const usedCodes = new Set<string>();
  for (const record of records) {
    for (const code of [record.data.code, ...record.data.aliases]) {
      if (usedCodes.has(code)) {
        throw new Error(`duplicate current parcel code ${code}`);
      }
      usedCodes.add(code);
    }
  }
  return {
    bindings,
    records: records.sort((a, b) => a.path.localeCompare(b.path)),
    added: added.sort(),
    deleted: previous
      .filter((record) => !currentPaths.has(record.path))
      .map((record) => record.path)
      .sort(),
    renamed: renamed.sort(),
    geometryChanged: geometryChanged.sort(),
    detailsChanged: detailsChanged.sort(),
    unresolved: unresolved.sort(),
    conflicts: conflicts.sort(),
    genplans
  };
};
