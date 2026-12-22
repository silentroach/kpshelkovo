import { defineRule } from '@oxlint/plugins';

export const noPackageMarkdownRenderRule = defineRule({
  meta: {
    type: 'problem',
    messages: { useWrapper: 'Render site body Markdown through @/lib/markdown/render.' }
  },
  createOnce(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== '@shelkovo/markdown' || node.importKind === 'type') {
          return;
        }

        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') {
            continue;
          }

          const { imported } = specifier;
          const name = imported.type === 'Identifier' ? imported.name : imported.value;
          if (name === 'render' || name === 'renderWithMetadata') {
            context.report({ node: specifier, messageId: 'useWrapper' });
          }
        }
      }
    };
  }
});
