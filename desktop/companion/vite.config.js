import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// The website's version (package.json), shown next to its changelog.
const webVersion = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;

// The companion's page. It imports Study Hub's own modules from ../../src, so
// it is built with the root project's Vite and Svelte (npm run companion:build).
const here = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  define: { __WEB_VERSION__: JSON.stringify(webVersion) },
  root: here,
  base: './',
  envDir: repo,
  plugins: [svelte()],
  server: { port: 5174, strictPort: true, fs: { allow: [repo] } },
  preview: { port: 5174, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
});
