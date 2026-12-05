import { eslintCompatPlugin } from '@oxlint/plugins';

import { noPackageMarkdownRenderRule } from './no-package-markdown-render.ts';
import { noConditionalEmptyObjectSpreadRule } from './rules/no-conditional-empty-object-spread.ts';

export default eslintCompatPlugin({
  meta: { name: 'local' },
  rules: {
    'no-conditional-empty-object-spread': noConditionalEmptyObjectSpreadRule,
    'no-package-markdown-render': noPackageMarkdownRenderRule
  }
});
