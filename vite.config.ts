import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const ownerEmail = (env.VITE_OWNER_EMAIL || env.ADMIN_EMAILS || '').split(',')[0].trim();

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: {
      __OWNER_EMAIL__: JSON.stringify(ownerEmail),
    },
    clearScreen: false,
    server: {
      port: 5173,
      strictPort: true,
      watch: {
        ignored: ['**/src-tauri/**'],
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return;
            if (/[\\/](@tiptap|prosemirror-|orderedmap|rope-sequence)[\\/]/.test(id)) {
              return 'vendor-editor';
            }
            if (/[\\/](jszip|pako|papaparse|lie|immediate|setimmediate)[\\/]/.test(id)) {
              return 'vendor-export';
            }
            if (/[\\/]@supabase[\\/]/.test(id)) {
              return 'vendor-supabase';
            }
            if (/[\\/]@dnd-kit[\\/]/.test(id)) {
              return 'vendor-dnd';
            }
            if (/[\\/]lucide-react[\\/]/.test(id)) {
              return 'vendor-icons';
            }
            if (/[\\/](react-router|@remix-run)[\\/]/.test(id)) {
              return 'vendor-router';
            }
            if (/[\\/](react-dom|react|scheduler)[\\/]/.test(id)) {
              return 'vendor-react';
            }
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        injectRegister: false,
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'pwa-192x192.png', 'pwa-512x512.png', 'tauri-sw-guard.js'],
        manifest: {
          name: 'Drama Ranking',
          short_name: 'Drama Ranking',
          description: 'Personal drama ranking and watchlist database',
          theme_color: '#093031',
          background_color: '#093031',
          display: 'standalone',
          start_url: '/',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/tauri-sw-guard.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallback: '/index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'supabase-rest-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/v1\/object\/public\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'supabase-media-cache',
                expiration: {
                  maxEntries: 500,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
  };
});
