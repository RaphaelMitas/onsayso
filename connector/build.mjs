import { build } from 'esbuild';

await build({
  entryPoints: ['connector/index.ts'],
  outfile: 'public/onsayso.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
