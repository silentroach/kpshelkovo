import { expect, it } from 'vitest';

import { createAstroMarkdownProcessor } from '../astro-processor';

it('applies typography in Astro Markdown and leaves inline code untouched', async () => {
  const renderer = await createAstroMarkdownProcessor().createRenderer({ syntaxHighlight: false });
  const { code } = await renderer.render('**8-10 октября** и `8-10 октября`');

  expect(code.trim().replaceAll('\u00A0', '·')).toMatchInlineSnapshot(
    `"<p><strong><span class="nowrap-date-range">8–10·октября</span></strong> и <code>8-10 октября</code></p>"`
  );
});
