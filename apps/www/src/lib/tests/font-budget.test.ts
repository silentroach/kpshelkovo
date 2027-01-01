import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative as relativePath, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mediaFonts, wwwFonts } from '@shelkovo/ui/fonts';
import { assert, describe, expect, it } from 'vitest';
import { z } from 'zod';

const appSrcRoot = fileURLToPath(new URL('../../', import.meta.url));
const appTestsRoot = fileURLToPath(new URL('../../../tests/', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
const uiRoot = join(workspaceRoot, 'packages/ui');
const sourceExtensions = new Set(['.astro', '.css', '.svelte']);
const ignoredSourceDirectories = new Set(['.astro', 'dist', 'node_modules']);
const allowedCssWeights = new Set(['400', '600', '700', 'inherit']);
const disallowedWeightClassPattern =
  /\bfont-(?:thin|extralight|light|medium|bold|extrabold|black)\b/gu;
const arbitraryWeightClassPattern = /\bfont-\[(\d+)\]/gu;
const cssWeightPattern = /font-weight:\s*([^;]+);/gu;
const fontPolicySchema = z.object({
  provider: z.object({ name: z.literal('npm') }),
  styles: z.tuple([z.literal('normal')]),
  formats: z.tuple([z.literal('woff2')]),
  display: z.literal('swap')
});

const collectSourceFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(directory, entry.name);

    if (entry.isDirectory()) {
      return ignoredSourceDirectories.has(entry.name) ? [] : collectSourceFiles(entryPath);
    }

    return sourceExtensions.has(extname(entry.name)) ? [entryPath] : [];
  });

const workspaceRelativePath = (filePath: string): string =>
  relativePath(workspaceRoot, filePath).split(sep).join('/');

const lineAt = (source: string, index: number): number => source.slice(0, index).split('\n').length;

const findWeightViolations = (filePath: string): readonly string[] => {
  const source = readFileSync(filePath, 'utf8');
  const relative = workspaceRelativePath(filePath);
  const violations: string[] = [];

  for (const match of source.matchAll(disallowedWeightClassPattern)) {
    violations.push(`${relative}:${lineAt(source, match.index)} ${match[0]}`);
  }
  for (const match of source.matchAll(arbitraryWeightClassPattern)) {
    violations.push(`${relative}:${lineAt(source, match.index)} ${match[0]}`);
  }
  for (const match of source.matchAll(cssWeightPattern)) {
    const weight = match[1]?.trim();

    if (weight && !allowedCssWeights.has(weight)) {
      violations.push(`${relative}:${lineAt(source, match.index)} font-weight: ${weight}`);
    }
  }

  return violations;
};

function uncached<T>(key: string, init: () => T | Promise<T>): Promise<T>;
function uncached(key: string): Promise<null>;
async function uncached<T>(_key: string, init?: () => T | Promise<T>) {
  return init ? init() : null;
}

describe('font budget', () => {
  it('keeps shared font definitions within the budget without resolving providers', () => {
    for (const font of [...wwwFonts, ...mediaFonts]) {
      fontPolicySchema.parse(font);
    }

    expect(
      [wwwFonts, mediaFonts].map((fonts) =>
        fonts.map(
          (font) =>
            `${font.name}: ${font.weights.join('/')} ${font.subsets.join('/')} (${font.cssVariable}; ${font.fallbacks.join(', ')})`
        )
      )
    ).toMatchInlineSnapshot(`
      [
        [
          "Fira Sans: 400/600 latin-ext/cyrillic/latin (--font-fira-sans; system-ui)",
          "PT Serif: 700 latin-ext/cyrillic/latin (--font-pt-serif; Georgia, serif)",
        ],
        [
          "Fira Sans: 600 cyrillic (--font-fira-sans; system-ui)",
          "PT Serif: 700 cyrillic (--font-pt-serif; Georgia, serif)",
        ],
      ]
    `);
  });

  for (const families of [wwwFonts, mediaFonts]) {
    const app = families === mediaFonts ? 'media' : 'www';
    it.each([...families])(
      `resolves local WOFF2 and Unicode ranges for ${app} $name`,
      async (font) => {
        await font.provider.init?.({
          root: new URL(`../../../../${app}/`, import.meta.url),
          storage: { getItem: uncached, setItem: () => {} },
          fetch: (url) => assert.fail(`Unexpected font request: ${url}`)
        });
        const result = await font.provider.resolveFont({
          familyName: font.name,
          weights: font.weights.map(String),
          styles: font.styles,
          formats: font.formats,
          subsets: font.subsets,
          options: font.options
        });
        assert.isDefined(result);
        const files = result.fonts.flatMap(({ src, unicodeRange }) =>
          src.flatMap((source) => ('url' in source ? [{ path: source.url, unicodeRange }] : []))
        );
        if (app === 'media') {
          expect(files).toHaveLength(font.subsets.length * font.weights.length);
        }
        for (const subset of font.subsets) {
          for (const weight of font.weights) {
            const suffix = `-${subset}-${weight}-normal.woff2`;
            const file = files.find(({ path }) => path.endsWith(suffix));
            assert.isDefined(file, suffix);
            expect(readFileSync(file.path).subarray(0, 4).toString()).toBe('wOF2');
            const packageRoot = dirname(dirname(file.path));
            const css = readFileSync(join(packageRoot, `${subset}-${weight}.css`), 'utf8');
            expect(css).toContain(`unicode-range: ${file.unicodeRange?.join(', ')};`);
          }
        }
      }
    );
  }

  it('keeps source weights within the shared budget', () => {
    const sourceFiles = [
      ...collectSourceFiles(appSrcRoot),
      ...collectSourceFiles(appTestsRoot),
      ...collectSourceFiles(join(uiRoot, 'src')),
      join(uiRoot, 'standalone-error.css')
    ];

    expect(sourceFiles.flatMap(findWeightViolations)).toEqual([]);
  });
});
