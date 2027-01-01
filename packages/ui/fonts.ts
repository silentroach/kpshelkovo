import { createRequire } from 'node:module';

import { fontProviders } from 'astro/config';

import { mediaFontFamilies, wwwFontFamilies } from './src/font-families';

const require = createRequire(import.meta.url);
const provider = fontProviders.npm({ remote: false, resolve: (id) => require.resolve(id) });
const packages = {
  '--font-fira-sans': '@fontsource/fira-sans',
  '--font-pt-serif': '@fontsource/pt-serif'
};

export const wwwFonts = wwwFontFamilies.map((family) => ({
  ...family,
  provider,
  options: { package: packages[family.cssVariable] }
}));

export const mediaFonts = mediaFontFamilies.map((family) => ({
  ...family,
  provider,
  options: {
    package: packages[family.cssVariable],
    file: `${family.subsets[0]}-${family.weights[0]}.css`
  }
}));
