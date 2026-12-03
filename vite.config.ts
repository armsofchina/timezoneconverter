import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  build: {
    target: 'es2020',
    // moment-timezone's tz database and the city database are intentionally bundled.
    chunkSizeWarningLimit: 1200,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Ask before activating a new version so nothing reloads unexpectedly.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'World Time — Clock, Converter & Meeting Planner',
        short_name: 'World Time',
        description:
          'Offline world clock, time zone converter and international meeting planner. Private: everything runs on your device.',
        lang: 'en',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        categories: ['productivity', 'utilities', 'travel'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          { name: 'Converter', short_name: 'Convert', url: '/converter', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Meeting Planner', short_name: 'Plan', url: '/planner', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Precache everything the app needs: HTML, JS (incl. tz + city data), CSS, fonts, icons.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // Control the page on first install so it is offline-ready immediately.
        // Updates still wait for the user's "Reload" (no skipWaiting).
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
});
