/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const apiTarget = process.env.COURTSIDE_API ?? 'http://127.0.0.1:8765'
const proxy = { '/api': { target: apiTarget, changeOrigin: true } }

const DAY = 24 * 60 * 60

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in src/pwa.ts
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png', 'pwa-64x64.png'],
      // The browser fetches install icons itself when it needs them; don't download them up front.
      includeManifestIcons: false,
      manifest: {
        id: '/',
        name: 'Courtside',
        short_name: 'Courtside',
        description: 'Live basketball scores, box scores, standings and player stats.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#07080f',
        background_color: '#07080f',
        categories: ['sports', 'news'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Standings', url: '/standings', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Search', url: '/search', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Favorites', url: '/favorites', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Take over as soon as a new version is installed (the page then reloads once),
        // instead of waiting until every tab and the installed app have been closed.
        skipWaiting: true,
        clientsClaim: true,
        // App shell: every built file, so screens open offline once visited.
        // Fonts: only the Latin subsets up front (the others load if a name ever needs them).
        globPatterns: [
          '**/*.{js,css,html,svg,png}',
          '**/inter-latin-wght-*.woff2',
          '**/barlow-condensed-latin-[0-9]*.woff2',
        ],
        globIgnores: ['**/pwa-192x192.png', '**/pwa-512x512.png', '**/maskable-icon-512x512.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Data: always try the network (live scores), fall back to the last copy offline.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'courtside-api',
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * DAY },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Any other font subset, cached the first time a page needs it.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: { cacheName: 'courtside-fonts', expiration: { maxEntries: 40, maxAgeSeconds: 365 * DAY } },
          },
          {
            // Logos and headshots (requested with CORS, so cached at their real size).
            urlPattern: /^https:\/\/a\.espncdn\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'espn-images',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy,
    // The Android project copies the build into itself; don't reload on those files.
    watch: { ignored: ['**/android/**', '**/playwright-report/**', '**/test-results/**'] },
  },
  preview: { port: 4173, strictPort: true, proxy },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.ts'],
  },
})
