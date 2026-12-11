/// <reference types="astro/client" />

import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import winterNight from '@/assets/home/home-hero-night-winter.png';
// @ts-expect-error Astro components are resolved by Astro/Vitest at test time.
import HomeHeroScenes from '@/components/home/hero-scenes/HomeHeroScenes.astro';
// @ts-expect-error Astro components are resolved by Astro/Vitest at test time.
import BaseLayout from '@/layouts/BaseLayout.astro';
// @ts-expect-error Astro page modules are resolved by Astro/Vitest at test time.
import HomePage from '@/pages/index.astro';
import { createAstroContainer } from '@/test/astro-container';

import { pickHeroScene } from '../hero-scenes';

// Hero markup does not depend on news or Astro's generated content store.
vi.mock('@/lib/news/load', () => ({ loadNewsArticles: async () => [] }));

const getImageTag = (html: string, attribute?: string): string => {
  const attributePattern = attribute ? `(?=[^>]*\\b${attribute}\\b)` : '';
  const tag = html.match(new RegExp(`<img\\b${attributePattern}[^>]*>`, 'u'))?.[0];
  if (!tag) throw new Error(`Expected image${attribute ? ` with ${attribute}` : ''}`);

  return tag;
};

const getResourceAttributes = (tag: string): readonly string[] =>
  [...tag.matchAll(/\s(src|srcset)="[^"]+"/gu)].map((match) => match[1] ?? '');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-06T12:00:00+03:00'));
});
afterEach(() => vi.useRealTimers());

describe('home hero markup', () => {
  it('leaves resource discovery to runtime while retaining a no-JS fallback', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(HomePage);
    const hero = html.match(/<section\b(?=[^>]*\bdata-home-hero-mode=)[\s\S]*?<\/section>/u)?.[0];
    if (!hero) throw new Error('Expected home hero section');

    const activeImage = getImageTag(hero, 'data-home-hero-image');
    const fallbackMarkup = hero.match(/<noscript>([\s\S]*?)<\/noscript>/u)?.[1];
    if (!fallbackMarkup) throw new Error('Expected no-JS hero fallback');
    const fallbackImage = getImageTag(fallbackMarkup, 'data-home-hero-fallback');

    expect({
      activeHidden: /\shidden(?:[\s=>])/u.test(activeImage),
      activePriority: /\sfetchpriority="high"/u.test(activeImage),
      activeResourceAttributes: getResourceAttributes(activeImage),
      fallbackAlt: /\salt="Панорама поселка Шелково"/u.test(fallbackImage),
      fallbackDimensions: [
        fallbackImage.match(/\swidth="([^"]+)"/u)?.[1],
        fallbackImage.match(/\sheight="([^"]+)"/u)?.[1]
      ],
      fallbackLoading: fallbackImage.match(/\sloading="([^"]+)"/u)?.[1],
      fallbackPriority: /\sfetchpriority="high"/u.test(fallbackImage),
      fallbackResourceAttributes: getResourceAttributes(fallbackImage),
      fallbackSizes: fallbackImage.match(/\ssizes="([^"]+)"/u)?.[1],
      runtimeSources: [...activeImage.matchAll(/\sdata-(day|night)-(src|srcset)="([^"]+)"/gu)].map(
        (match) => `${match[1]}-${match[2]}`
      )
    }).toMatchInlineSnapshot(`
      {
        "activeHidden": true,
        "activePriority": true,
        "activeResourceAttributes": [],
        "fallbackAlt": true,
        "fallbackDimensions": [
          "2172",
          "724",
        ],
        "fallbackLoading": "eager",
        "fallbackPriority": true,
        "fallbackResourceAttributes": [
          "src",
          "srcset",
        ],
        "fallbackSizes": "100vw",
        "runtimeSources": [
          "day-src",
          "day-srcset",
          "night-src",
          "night-srcset",
        ],
      }
    `);
  });

  // Both Moscow date boundaries fall at night, so the no-JS fallback is the night image.
  it.each([
    ['2026-10-31T20:59:59Z', '', 2172],
    ['2026-10-31T21:00:00Z', '-winter', 2048],
    ['2027-03-31T20:59:59Z', '-winter', 2048],
    ['2027-03-31T21:00:00Z', '', 2172]
  ])('renders one seasonal set at %s', async (instant, suffix, width) => {
    vi.setSystemTime(new Date(instant));
    const container = await createAstroContainer();
    const html = await container.renderToString(HomePage);
    const section = await container.renderToString(BaseLayout, {
      props: { title: 'Статус', description: 'Статус сервисов' },
      request: new Request('https://kpshelkovo.online/status/')
    });
    const active = getImageTag(html, 'data-home-hero-image');
    const fallback = getImageTag(html, 'data-home-hero-fallback');

    for (const mode of ['day', 'night']) {
      expect(active).toContain(`home-hero-${mode}${suffix}.png`);
    }
    expect(fallback).toContain(`home-hero-night${suffix}.png`);
    expect(fallback).toContain(` ${width}w"`);
    expect([...html.matchAll(/data-home-hero-scene="([^"]+)"/gu)].map((match) => match[1]))
      .toMatchInlineSnapshot(`
        [
          "headlights",
          "porch",
          "firework",
          "ufo",
        ]
      `);
    expect(html).toMatch(
      new RegExp(`property="og:image" content="[^"]*/home-social${suffix}\\.jpg`)
    );
    for (const page of [html, section]) {
      expect(/<header\b[^>]*\bdata-winter-header(?=[=\s>])/u.test(page)).toBe(suffix === '-winter');
    }
  });

  it('reserves half of visits for the photo and the last percent for the UFO', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(HomeHeroScenes, {
      props: { panorama: winterNight }
    });
    const staticChance = Number(html.match(/data-home-hero-scenes="([^"]+)"/u)?.[1]);
    const scenes = [...html.matchAll(/data-home-hero-scene="([^"]+)" data-weight="([^"]+)"/gu)];
    const weights = scenes.map((scene) => Number(scene[2]));
    const porchStart = 0.5 + 0.49 / 3;
    const fireworkStart = 0.5 + 0.98 / 3;
    const rolls = [
      0,
      0.499999,
      0.5,
      porchStart - 1e-6,
      porchStart,
      fireworkStart - 1e-6,
      fireworkStart,
      0.989999,
      0.99,
      0.999999
    ];

    expect(rolls.map((roll) => scenes[pickHeroScene(weights, staticChance, roll)]?.[1] ?? 'static'))
      .toMatchInlineSnapshot(`
        [
          "static",
          "static",
          "headlights",
          "headlights",
          "porch",
          "porch",
          "firework",
          "firework",
          "ufo",
          "ufo",
        ]
      `);
  });

  it('omits the scenes when the marked photo is replaced at the same dimensions', async () => {
    const container = await createAstroContainer();
    const html = await container.renderToString(HomeHeroScenes, {
      props: {
        panorama: {
          width: winterNight.width,
          height: winterNight.height,
          fsPath: fileURLToPath(
            new URL('../../../assets/home/home-hero-day-winter.png', import.meta.url)
          )
        }
      }
    });

    expect(html).not.toContain('data-home-hero-scene=');
  });
});
