import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { fontProviders } from 'astro/config';

import { mediaFontFamilies, wwwFontFamilies } from './src/font-families';
import type { LocalFontFamily } from './src/font-types';

const require = createRequire(import.meta.url);
const sources = {
  '--font-fira-sans': 'fira-sans',
  '--font-pt-serif': 'pt-serif'
};

// Fontsource 6 publishes one face per subset/weight stylesheet.
const readUnicodeRange = (stylesheet: string): string => {
  const css = readFileSync(require.resolve(stylesheet), 'utf8');
  const [first, extra] = css.matchAll(/unicode-range:\s*([^;}]+)/gu);
  const range = first?.[1]?.trim();
  if (!range || extra) {
    throw new Error(`Expected one unicode-range in ${stylesheet}`);
  }
  return range;
};

const localFonts = (families: typeof wwwFontFamilies | typeof mediaFontFamilies) =>
  families.map((family) => {
    const source = sources[family.cssVariable];
    const variants = family.subsets.flatMap((subset) =>
      family.styles.flatMap((style) =>
        family.weights.map(
          (weight) =>
            ({
              weight,
              style,
              unicodeRange: [readUnicodeRange(`@fontsource/${source}/${subset}-${weight}.css`)],
              src: [
                require.resolve(
                  `@fontsource/${source}/files/${source}-${subset}-${weight}-${style}.woff2`
                )
              ]
            }) satisfies LocalFontFamily['options']['variants'][number]
        )
      )
    );
    const [first, ...rest] = variants;
    if (!first) {
      throw new Error(`No local font variants: ${family.name}`);
    }

    return {
      ...family,
      provider: fontProviders.local(),
      options: { variants: [first, ...rest] }
    } satisfies LocalFontFamily;
  });

export const wwwFonts = localFonts(wwwFontFamilies);
export const mediaFonts = localFonts(mediaFontFamilies);
