import { describe, it } from 'node:test';

import { RuleTester } from 'oxlint/plugins-dev';

import { noPackageMarkdownRenderRule } from './no-package-markdown-render.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

tester.run('no-package-markdown-render', noPackageMarkdownRenderRule, {
  valid: [
    "import { renderMarkdown } from '@/lib/markdown/render';",
    "import { render } from 'astro:content';",
    "import { md as render, extractMarkdownText, satteriTypograf, type render as Renderer } from '@shelkovo/markdown';",
    "import type { renderWithMetadata } from '@shelkovo/markdown';",
    "import * as markdown from '@shelkovo/markdown'; markdown.md.paragraph('body');",
    "export { render } from '@shelkovo/markdown';",
    "const { render } = await import('@shelkovo/markdown');"
  ],
  invalid: [
    {
      code: "import { render } from '@shelkovo/markdown';",
      errors: [{ messageId: 'useWrapper' }]
    },
    {
      code: "import { type RenderOptions, renderWithMetadata as raw } from '@shelkovo/markdown';",
      errors: [{ messageId: 'useWrapper' }]
    }
  ]
});
