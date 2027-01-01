import type { AstroUserConfig } from 'astro';

// Later faces win for shared characters (spaces and accents) in Fontsource 6.
const subsets: [string, ...string[]] = ['latin-ext', 'cyrillic', 'latin'];

const firaSans = {
  name: 'Fira Sans',
  cssVariable: '--font-fira-sans' as const,
  weights: [400, 600],
  styles: ['normal'],
  subsets,
  formats: ['woff2'],
  display: 'swap',
  optimizedFallbacks: true,
  fallbacks: ['system-ui']
} satisfies Omit<NonNullable<AstroUserConfig['fonts']>[number], 'provider'>;

const ptSerif = {
  name: 'PT Serif',
  cssVariable: '--font-pt-serif' as const,
  weights: [700],
  styles: ['normal'],
  subsets,
  formats: ['woff2'],
  display: 'swap',
  optimizedFallbacks: true,
  fallbacks: ['Georgia', 'serif']
} satisfies Omit<NonNullable<AstroUserConfig['fonts']>[number], 'provider'>;

export const wwwFontFamilies = [firaSans, ptSerif];

export const mediaFontFamilies = [
  { ...firaSans, weights: [600], subsets: ['cyrillic'], optimizedFallbacks: false },
  { ...ptSerif, subsets: ['cyrillic'], optimizedFallbacks: false }
] satisfies Array<Omit<NonNullable<AstroUserConfig['fonts']>[number], 'provider'>>;
