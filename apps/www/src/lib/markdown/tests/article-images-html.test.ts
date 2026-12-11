import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';

import { createPersonMentionTarget } from '@/lib/people/mentions';

import { renderMarkdown } from '../render';

const original = 'https://media.kpshelkovo.online/kb/map.png';
const preview = {
  src: '/map.webp',
  width: 800,
  height: 600,
  sizes: '100vw',
  srcSet: '/small.webp 400w, /map.webp 800w'
};
const articleImages = new Map([[original, preview]]);
const image = `![Карта](${original} "Схема.")`;

describe('article image HTML', () => {
  it('preserves captions, mentions and authored links for repeated images', () => {
    const { document } = new Window();
    document.body.innerHTML = renderMarkdown(
      `${image}\n\n@kschemelinin\n\n[![План][map]](/source/)\n\n[map]: ${original}`,
      {
        articleImages,
        eagerImages: true,
        mentions: {
          registry: new Map([
            ['kschemelinin', createPersonMentionTarget('kschemelinin', 'Кирилл Щемелинин')]
          ]),
          context: 'article'
        }
      }
    );
    expect(document.querySelector('figcaption')?.textContent).toBe('Схема.');
    expect(
      Array.from(document.links, (link) => [
        link.getAttribute('href'),
        link.querySelector('img')?.alt,
        link.querySelector('img')?.getAttribute('loading')
      ])
    ).toMatchInlineSnapshot(`
      [
        [
          "https://media.kpshelkovo.online/kb/map.png",
          "Карта",
          "eager",
        ],
        [
          "/people/kschemelinin/",
          undefined,
          undefined,
        ],
        [
          "/source/",
          "План",
          "lazy",
        ],
      ]
    `);
    const img = document.querySelector('figure > a > img');
    expect(['src', 'width', 'height', 'srcset', 'sizes'].map((name) => img?.getAttribute(name)))
      .toMatchInlineSnapshot(`
      [
        "/map.webp",
        "800",
        "600",
        "/small.webp 400w, /map.webp 800w",
        "100vw",
      ]
    `);
  });

  it('defers even the first image after long text or several blocks', () => {
    const openings = ['Коротко.', 'Текст '.repeat(110), 'А\n\nБ\n\nВ'];
    expect(
      openings.map(
        (opening) =>
          renderMarkdown(`${opening}\n\n${image}`, { articleImages, eagerImages: true }).match(
            /loading="(\w+)"/u
          )?.[1]
      )
    ).toEqual(['eager', 'lazy', 'lazy']);
  });

  it('leaves other images under the normal document policy', () => {
    const other = '![Фото](/local.jpeg)';
    expect(renderMarkdown(other, { articleImages, eagerImages: true })).toBe(
      renderMarkdown(other, { eagerImages: true })
    );
  });

  it('keeps the first preview eager after a local icon', () => {
    const { document } = new Window();
    document.body.innerHTML = renderMarkdown(`![Иконка](/icon.svg)\n\n${image}`, { articleImages });
    expect(
      Array.from(document.querySelectorAll('img'), (img) => img.getAttribute('loading'))
    ).toEqual(['lazy', 'eager']);
  });
});
