import { parse, stringify } from 'yaml';

import { publicationsSchema } from './publication-schema.ts';
import type { PublicationRecord } from './publication-types.ts';

export const readPublications = (yaml: string): readonly PublicationRecord[] =>
  publicationsSchema.parse(parse(yaml)).map(({ archived, numbers, series, genplan }) => {
    if (new Set(numbers).size !== numbers.length) {
      throw new Error(`Duplicate publication cadastral number: ${numbers}`);
    }
    return {
      archived,
      numbers: numbers.toSorted(),
      genplan,
      series: series.map(({ published_on, closed, house, observations }, index) => {
        if (
          (!closed && (archived || index !== series.length - 1)) ||
          observations[0]!.on !== published_on ||
          observations.some(
            ({ on, price }, i) =>
              i > 0 && (observations[i - 1]!.on > on || observations[i - 1]!.price === price)
          )
        ) {
          throw new Error(`Invalid private price series for ${numbers} (${published_on})`);
        }
        return { publishedOn: published_on, closed: !!closed, house: !!house, observations };
      })
    };
  });

export const writePublications = (records: readonly PublicationRecord[]): string =>
  stringify(
    records.map(({ archived, numbers, series, genplan }) => ({
      archived,
      numbers,
      genplan,
      series: series.length
        ? series.map(({ publishedOn, closed, house, observations }) => ({
            published_on: publishedOn,
            closed: closed || undefined,
            house: house || undefined,
            observations
          }))
        : undefined
    })),
    { lineWidth: 0 }
  );
