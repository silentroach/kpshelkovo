import { beforeEach, describe, expect, it, vi } from 'vitest';

import { prepareArticleImages } from '@/lib/markdown/article-images';

const assets = vi.hoisted(() => ({
  inferRemoteSize: vi.fn(),
  getImage: vi.fn()
}));

vi.mock('astro:assets', () => assets);

const media = 'https://media.kpshelkovo.online';
const original = `${media}/kb/map.PNG?v=2#north`;
const prepare = (markdown: string) => prepareArticleImages(markdown, 'kb/map.md', '80vw');

describe('prepareArticleImages', () => {
  beforeEach(() => {
    assets.inferRemoteSize.mockReset().mockResolvedValue({ width: 2000, height: 1500 });
    assets.getImage.mockReset().mockResolvedValue({
      src: '/map.webp',
      srcSet: { attribute: '/small.webp 400w, /map.webp 800w' }
    });
  });

  it('resolves reference images and preserves the exact PNG and JPEG URLs', async () => {
    const images = await prepare(
      `![Map][plan] ![Photo](${media}/news/a.jpg) ![Review](${media}/reviews/b.jpeg)\n\n[plan]: ${original}`
    );

    expect(Array.from(images?.keys() ?? [])).toEqual([
      original,
      `${media}/news/a.jpg`,
      `${media}/reviews/b.jpeg`
    ]);
    expect(images?.get(original)).toMatchInlineSnapshot(`
      {
        "height": 1500,
        "sizes": "80vw",
        "src": "/map.webp",
        "srcSet": "/small.webp 400w, /map.webp 800w",
        "width": 2000,
      }
    `);
  });

  it('skips other origins, credentials, unsupported paths and formats, links and code', async () => {
    const images = await prepare(`
![](http://media.kpshelkovo.online/kb/a.png)
![](https://media.kpshelkovo.online.example.org/kb/a.jpg)
![](https://media.kpshelkovo.online:8443/kb/a.jpg)
![](https://user@media.kpshelkovo.online/kb/a.jpg)
![](/kb/a.png)
![](${media}/other/a.png)
![](${media}/kb/a.svg?name=a.png)
![](${media}/kb/a.webp)
[Map](${original})
\`![](${original})\`
`);

    expect(images).toBeUndefined();
    expect(assets.inferRemoteSize).not.toHaveBeenCalled();
    expect(assets.getImage).not.toHaveBeenCalled();
  });

  it('measures and transforms the same inline and reference image only once', async () => {
    await prepare(`![](${original}) [![Map][plan]](/map/)\n\n[plan]: ${original}`);

    expect(assets.inferRemoteSize).toHaveBeenCalledExactlyOnceWith(original);
    expect(assets.getImage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ src: original, format: 'webp' })
    );
  });

  it('does not upscale the fallback or duplicate candidates for a small original', async () => {
    assets.inferRemoteSize.mockResolvedValueOnce({ width: 240, height: 180 });
    await prepare(`![](${original})`);

    expect(assets.getImage).toHaveBeenCalledWith(
      expect.objectContaining({ width: 240, height: 180, widths: [240] })
    );
  });

  it.each(['inferRemoteSize', 'getImage'] as const)(
    'reports source and URL when %s fails',
    async (step) => {
      const cause = new Error('Unavailable');
      assets[step].mockRejectedValueOnce(cause);

      await expect(prepare(`![](${original})`)).rejects.toMatchObject({
        message: expect.stringContaining(`kb/map.md: ${original}`),
        cause
      });
    }
  );
});
