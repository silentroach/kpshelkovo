import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { expect, it } from 'vitest';

import { checkStaticHtml } from '../static-html-checks';

it('checks links against public paths and reports broken links and missing alt with their source', async () => {
  await using output = await mkdtempDisposable(join(tmpdir(), 'static-html-'));
  for (const file of [
    'news/index.html',
    'profile/security/index.html',
    'auth/callback/index.html',
    'news.md'
  ]) {
    const path = join(output.path, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, '');
  }
  await writeFile(
    join(output.path, 'index.html'),
    `<a href="/">Home</a>
     <a href="/news?year=2026#first">News</a>
     <a href="/news.md">Markdown</a>
     <a href="/profile/security/">Profile</a>
     <a href="/auth/callback/">Callback</a>
     <a href="https://other.example/missing">External</a>
     <a href="https://example.com/news/">Redirect</a>
     <a href="/missing">Missing</a>
     <img src="/photo.jpg"><img src="/decoration.jpg" alt="">`
  );

  const warnings: string[] = [];
  await checkStaticHtml(output.path, 'https://example.com', (message) => warnings.push(message));
  expect(warnings).toMatchInlineSnapshot(`
    [
      "Internal links: index.html links to "https://example.com/news/" but the public path is "/news".",
      "Internal links: index.html links to "/missing" which isn't in the build (404).",
      "Image alt validation: index.html has an image without alt: /photo.jpg.",
    ]
  `);
});
