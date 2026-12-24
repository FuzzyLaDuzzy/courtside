/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { ESPN_SITE } from './src/espn/urls'

const apiTarget = process.env.COURTSIDE_API ?? 'http://127.0.0.1:8765'
const proxy = { '/api': { target: apiTarget, changeOrigin: true } }

const DAY = 24 * 60 * 60

/**
 * Two head tags that make the first screen arrive sooner:
 * - a script that asks ESPN for the home screen's data (today's and yesterday's games, the calendar)
 *   while the app's code is still downloading; the ESPN client takes those requests over;
 * - a preload for the main text font, which the browser would otherwise find only after the CSS.
 */
function fasterFirstScreen(): Plugin {
  let base = '/'
  return {
    name: 'courtside-faster-first-screen',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((file) => /inter-latin-wght-normal-[\w-]+\.woff2$/.test(file))
        return {
          // In place of the marker: ahead of the stylesheet, which would otherwise hold the script back.
          html: html.replace(/<!-- early-data:[^>]*-->/, `<script>${earlyDataScript()}</script>`),
          tags: font
            ? [
                {
                  tag: 'link',
                  attrs: { rel: 'preload', href: `${base}${font}`, as: 'font', type: 'font/woff2', crossorigin: '' },
                  injectTo: 'head',
                },
              ]
            : [],
        }
      },
    },
  }
}

/** League day (YYYYMMDD, US Eastern, rolling over at 6am) as src/lib/dates.ts computes it. */
function earlyDataScript(): string {
  return `
      (function () {
        try {
          if (location.pathname !== '/' || /[?&]d=/.test(location.search)) return;
          var parts = {};
          new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
            .formatToParts(new Date(Date.now() - 6 * 3600 * 1000))
            .forEach(function (p) { parts[p.type] = p.value; });
          var today = parts.year + parts.month + parts.day;
          var yesterday = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day - 1)).toISOString().slice(0, 10).replace(/-/g, '');
          var early = (window.__courtsideEarly = {});
          var get = function (address) {
            // A plain GET with no headers: ESPN allows any origin, so the browser sends no preflight.
            var url = new URL(address).toString();
            var request = fetch(url).then(function (r) {
              if (!r.ok) throw new Error(String(r.status));
              return r.json();
            });
            request.catch(function () {});
            early[url] = request;
          };
          var scoreboard = ${JSON.stringify(`${ESPN_SITE}/scoreboard`)};
          get(scoreboard + '?dates=' + today);
          get(scoreboard + '?dates=' + yesterday);
          get(scoreboard); // the calendar
        } catch (e) {}
      })();
    `
}

export default defineConfig({
  define: {
    // Copies of data saved on the device belong to the build that saved them (src/lib/savedData.ts).
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(Date.now().toString(36)),
  },
  plugins: [
    vue(),
    fasterFirstScreen(),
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
        // Alerts have a worker of their own, and Firebase loads with the first bell.
        globIgnores: ['**/firebase-messaging-sw.js', '**/web-*.js', '**/badge-96x96.png', '**/pwa-192x192.png', '**/pwa-512x512.png', '**/maskable-icon-512x512.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // What only the server has (the AI): try the network, fall back to the last copy offline.
            // Everything else is the fallback for ESPN, and each screen saves its own last copy
            // (src/lib/savedData.ts): an older answer kept here would replace that newer one.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/(ai|games\/[^/]+\/story)$/.test(url.pathname),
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
