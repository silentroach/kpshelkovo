import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { create } from 'fontkitten';

// Resolve the same Fontsource packages as Astro, independently of system fonts.
const ui = createRequire(createRequire(import.meta.url).resolve('@shelkovo/ui/fonts'));

function face(family: string, weight: number) {
  const subsets = ['latin', 'cyrillic'].map((subset) => {
    const file = `@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff2`;
    const font = create(readFileSync(ui.resolve(file)));
    if (font.type !== 'WOFF2') {
      throw new Error(`Expected WOFF2: ${file}`);
    }
    return font;
  });
  return (text: string, size: number, x: number, y: number) => {
    let width = 0;
    let d = '';
    for (const char of text) {
      const code = char.codePointAt(0)!;
      const font = subsets.find((item) => item.hasGlyphForCodePoint(code));
      if (!font) {
        throw new Error(`Missing glyph in ${family} ${weight}: ${char}`);
      }
      const glyph = font.glyphForCodePoint(code);
      d += glyph.path.translate(width, 0).toSVG();
      width += glyph.advanceWidth;
    }
    const scale = Math.min(size / subsets[0]!.unitsPerEm, 440 / width);
    return `<path transform="translate(${x} ${y}) scale(${scale} ${-scale})" d="${d}"/>`;
  };
}

export const regular = face('fira-sans', 400);
export const semibold = face('fira-sans', 600);
export const headline = face('pt-serif', 700);
