import { defineConfig, globalIgnores } from 'eslint/config';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import convexPlugin from '@convex-dev/eslint-plugin';

const houseRules = {
  rules: {
    'no-comments': {
      meta: {
        type: 'problem',
        messages: { comment: 'Comments are not allowed. Rename or restructure so the code says it.' },
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              context.report({ loc: comment.loc, messageId: 'comment' });
            }
          },
        };
      },
    },
  },
};

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypescript,
  ...convexPlugin.configs.recommended,
  {
    linterOptions: { noInlineConfig: true },
    plugins: { house: houseRules },
    rules: {
      'house/no-comments': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Identifier[name=/^use(Layout|Insertion)?Effect$/]',
          message: 'Effects are not allowed. Derive state, use an event handler, or a Convex query.',
        },
      ],
    },
  },
  globalIgnores(['convex/_generated', 'public/onsayso.mjs']),
]);
