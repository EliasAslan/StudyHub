import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// The website's version (package.json), shown next to its changelog.
const webVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

export default defineConfig({
  define: { __WEB_VERSION__: JSON.stringify(webVersion) },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/apple-touch-icon.png'],
      // public/manifest.webmanifest is authored by hand so the same file
      // works in dev and in the production build.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: '/index.html',
        // Only read when the assistant opens a PDF, so not loaded ahead for everyone.
        globIgnores: ['**/pdf*'],
        // The widget preview and install file are real files, not app routes.
        navigateFallbackDenylist: [new RegExp('^/seelen/'), new RegExp('^/oauth-callback'), new RegExp('^/widget-bridge'), new RegExp('^/datenschutz'), new RegExp('^/nutzungsbedingungen'), new RegExp('^/google'), new RegExp('^/connect'), new RegExp('^/oauth/'), new RegExp('^/mcp'), new RegExp('^/api/'), new RegExp('^/\\.well-known/')],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      // The widget bridge is a second, tiny page the Seelen widget embeds.
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        bridge: fileURLToPath(new URL('./widget-bridge.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
