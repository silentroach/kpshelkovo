import { z } from 'astro/zod';

import type { mediaFontFamilies, wwwFontFamilies } from './font-families';

const fontDataSchema = z.record(
  z.string(),
  z.array(
    z.object({
      weight: z.string(),
      style: z.string(),
      src: z.tuple([z.object({ url: z.string().min(1), format: z.literal('woff2') })])
    })
  )
);

// Fontsource 6 omits subset labels. Its full stylesheets may include extra faces.
export const assertFontData = (
  data: unknown,
  families: typeof wwwFontFamilies | typeof mediaFontFamilies
): void => {
  const resolved = fontDataSchema.parse(data);

  for (const family of families) {
    const faces = resolved[family.cssVariable] ?? [];

    for (const weight of family.weights) {
      for (const style of family.styles) {
        const matchingFaces = faces.filter(
          (face) => face.weight === String(weight) && face.style === style
        );
        const sources = new Set(matchingFaces.map((face) => face.src[0].url));
        if (
          sources.size !== matchingFaces.length ||
          sources.size < family.subsets.length ||
          (family.subsets.length === 1 && sources.size > 1)
        ) {
          const expected =
            family.subsets.length === 1
              ? 'one subset'
              : `at least ${family.subsets.length} distinct subsets`;
          throw new Error(
            `Invalid font faces: ${family.name} ${weight} ${style} (expected ${expected})`
          );
        }
      }
    }
  }
};
